from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.phase4_5 import get_db, router as phase4_5_router
from app.db.base import Base
from app.db.models import Asset, DataSource
from app.engine.recovery_executor import compute_file_sha256


def _build_test_env(tmp_path: Path, db_name: str = "phase4_5_test.db"):
    db_file = tmp_path / db_name
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = FastAPI()
    app.include_router(phase4_5_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app), TestingSessionLocal, engine


def test_phase4_5_compliance_risk_jobs_and_reports(tmp_path: Path):
    client, SessionLocal, engine = _build_test_env(tmp_path)

    src_dir = tmp_path / "enterprise_docs"
    src_dir.mkdir()

    sensitive_file = src_dir / "hr_secrets.txt"
    sensitive_file.write_text(
        "\n".join(
            [
                "Employee Tax PAN: ABCDE1234F",
                "Contact Email: finance.lead@acmecorp.example",
                "Phone: +91 9876543210",
                "AWS Access Key: AKIAIOSFODNN7EXAMPLE",
                "Internal Codeword: PROJECT_OMEGA_CONFIDENTIAL",
            ]
        ),
        encoding="utf-8",
    )

    clean_file = src_dir / "readme.txt"
    clean_file.write_text("Public operational guidelines for daily backups.", encoding="utf-8")

    db = SessionLocal()
    try:
        source = DataSource(
            name="Compliance Source",
            source_type="local_folder",
            normalized_location=str(src_dir),
            status="active",
        )
        db.add(source)
        db.flush()

        for file_path in (sensitive_file, clean_file):
            asset = Asset(
                source_id=source.id,
                name=file_path.name,
                canonical_path=str(file_path),
                relative_path=file_path.name,
                extension=".txt",
                mime_type="text/plain",
                category="text",
                is_supported=True,
                size_bytes=file_path.stat().st_size,
                fingerprint=f"fp-{file_path.name}",
                content_sha256=compute_file_sha256(file_path),
                triage_status="healthy",
                discovery_status="discovered",
            )
            db.add(asset)
        db.commit()

        source_id = source.id
        sensitive_asset_id = (
            db.query(Asset).filter(Asset.name == "hr_secrets.txt").one().id
        )
    finally:
        db.close()

    # 1. Create custom policy rule
    rule_res = client.post(
        "/api/v1/compliance/rules",
        json={
            "name": "Project Omega Guard",
            "rule_type": "keyword",
            "pattern": "PROJECT_OMEGA_CONFIDENTIAL",
            "finding_type": "internal_secret",
            "severity": "high",
            "auto_triage_status": "flagged",
            "description": "Detect internal project codeword",
        },
    )
    assert rule_res.status_code == 201
    rule_id = rule_res.json()["id"]

    # 2. Run compliance scan (auto-extracts missing files first)
    scan_res = client.post(
        f"/api/v1/sources/{source_id}/compliance/scan",
        json={"auto_extract_missing": True, "auto_flag_high_risk": True},
    )
    assert scan_res.status_code == 200
    scan_data = scan_res.json()
    assert scan_data["assets_scanned"] == 2
    assert scan_data["findings_created"] >= 5
    assert scan_data["critical_count"] >= 1
    assert scan_data["high_count"] >= 2
    assert scan_data["assets_flagged"] == 1

    # 3. Verify masked snippets never expose raw secrets
    findings_res = client.get(
        "/api/v1/compliance/findings",
        params={"source_id": source_id},
    )
    assert findings_res.status_code == 200
    findings = findings_res.json()["items"]
    finding_types = {f["finding_type"] for f in findings}
    assert {"api_secret", "pan", "email", "phone", "internal_secret"}.issubset(
        finding_types
    )
    for f in findings:
        assert "AKIAIOSFODNN7EXAMPLE" not in f["masked_snippet"]
        assert "ABCDE1234F" not in f["masked_snippet"]

    # 4. Suppress one finding and confirm re-scan preserves status
    email_finding = next(f for f in findings if f["finding_type"] == "email")
    patch_res = client.patch(
        f"/api/v1/compliance/findings/{email_finding['id']}",
        json={"status": "acknowledged"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "acknowledged"

    rescan_res = client.post(
        f"/api/v1/sources/{source_id}/compliance/scan",
        json={"auto_extract_missing": False, "auto_flag_high_risk": True},
    )
    assert rescan_res.status_code == 200
    open_emails = client.get(
        "/api/v1/compliance/findings",
        params={"source_id": source_id, "finding_type": "email", "status": "open"},
    ).json()["total"]
    assert open_emails == 0

    # 5. Executive Risk Dashboard
    risk_res = client.get(
        "/api/v1/compliance/risk-dashboard",
        params={"source_id": source_id},
    )
    assert risk_res.status_code == 200
    risk_data = risk_res.json()
    assert risk_data["overall_risk_score"] > 0
    assert risk_data["total_open_findings"] >= 4
    assert len(risk_data["top_risky_assets"]) == 1
    assert risk_data["top_risky_assets"][0]["asset_id"] == sensitive_asset_id

    # 6. Queue risky asset for quarantine and run dry-run recovery via Background Job
    quarantine_root = tmp_path / "quarantine_vault"
    q_res = client.post(
        f"/api/v1/compliance/assets/{sensitive_asset_id}/quarantine",
        json={
            "quarantine_root": str(quarantine_root),
            "notes": "Auto-quarantine test",
        },
    )
    assert q_res.status_code == 200
    assert q_res.json()["status"] == "planned"

    job_res = client.post(
        "/api/v1/jobs",
        params={"run_inline": "true"},
        json={
            "job_type": "recovery_execute",
            "source_id": source_id,
            "params": {"dry_run": True},
        },
    )
    assert job_res.status_code == 202
    job_data = job_res.json()
    assert job_data["status"] == "completed"
    assert job_data["progress_pct"] == 100
    assert job_data["result_json"]["succeeded_count"] == 1

    fetched_job = client.get(f"/api/v1/jobs/{job_data['id']}")
    assert fetched_job.status_code == 200
    assert fetched_job.json()["status"] == "completed"

    # 7. Export reports (JSON, CSV findings, CSV audit, HTML)
    json_rep = client.get(
        "/api/v1/reports/compliance/json",
        params={"source_id": source_id},
    )
    assert json_rep.status_code == 200
    assert json_rep.json()["findings_total"] >= 4
    assert json_rep.json()["audit_logs_total"] == 1

    csv_findings = client.get(
        "/api/v1/reports/compliance/csv",
        params={"source_id": source_id, "section": "findings"},
    )
    assert csv_findings.status_code == 200
    assert "masked_snippet" in csv_findings.text

    csv_audit = client.get(
        "/api/v1/reports/compliance/csv",
        params={"source_id": source_id, "section": "audit"},
    )
    assert csv_audit.status_code == 200
    assert "quarantine" in csv_audit.text

    html_rep = client.get(
        "/api/v1/reports/compliance/html",
        params={"source_id": source_id},
    )
    assert html_rep.status_code == 200
    assert "Enterprise Data Compliance & Recovery Audit Report" in html_rep.text

    # 8. Delete custom rule cleanly
    del_res = client.delete(f"/api/v1/compliance/rules/{rule_id}")
    assert del_res.status_code == 204

    engine.dispose()


def test_phase4_5_rbac_enforcement(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("EDS_RBAC_ENABLED", "true")
    monkeypatch.setenv("EDS_ADMIN_API_KEY", "test-admin-key")
    monkeypatch.setenv("EDS_AUDITOR_API_KEY", "test-auditor-key")

    client, _SessionLocal, engine = _build_test_env(tmp_path, db_name="rbac_test.db")

    # Missing key -> 401
    unauth = client.get("/api/v1/auth/status")
    assert unauth.status_code == 401

    # Auditor can read risk dashboard & auth status
    auditor_headers = {"X-API-Key": "test-auditor-key"}
    auth_status = client.get("/api/v1/auth/status", headers=auditor_headers)
    assert auth_status.status_code == 200
    assert auth_status.json()["rbac_enabled"] is True
    assert auth_status.json()["role"] == "auditor"

    dash = client.get("/api/v1/compliance/risk-dashboard", headers=auditor_headers)
    assert dash.status_code == 200

    # Auditor cannot create policy rules -> 403
    forbidden = client.post(
        "/api/v1/compliance/rules",
        headers=auditor_headers,
        json={
            "name": "Blocked Rule",
            "rule_type": "keyword",
            "pattern": "SECRET",
            "severity": "high",
        },
    )
    assert forbidden.status_code == 403

    # Admin can create policy rules -> 201
    admin_headers = {"X-API-Key": "test-admin-key"}
    created = client.post(
        "/api/v1/compliance/rules",
        headers=admin_headers,
        json={
            "name": "Allowed Admin Rule",
            "rule_type": "keyword",
            "pattern": "SECRET",
            "severity": "high",
        },
    )
    assert created.status_code == 201

    engine.dispose()