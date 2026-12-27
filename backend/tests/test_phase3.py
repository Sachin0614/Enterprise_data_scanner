from pathlib import Path

from docx import Document as DocxDocument
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.phase3 import get_db, router as phase3_router
from app.db.base import Base
from app.db.models import Asset, DataSource, RecoveryManifestItem
from app.engine.recovery_executor import compute_file_sha256


def _build_test_env(tmp_path: Path):
    db_file = tmp_path / "phase3_test.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = FastAPI()
    app.include_router(phase3_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app), TestingSessionLocal, engine


def test_phase3_extraction_fts_and_recovery_execution(tmp_path: Path):
    client, SessionLocal, engine = _build_test_env(tmp_path)

    src_dir = tmp_path / "source_data"
    src_dir.mkdir()

    # Create sample CSV, DOCX, XLSX files
    csv_path = src_dir / "invoices.csv"
    csv_path.write_text("invoice_id,vendor,amount\nINV-901,AcmeCorp,4500\n", encoding="utf-8")

    docx_path = src_dir / "policy.docx"
    doc = DocxDocument()
    doc.add_paragraph("Confidential Disaster Recovery Playbook for Bareilly Node.")
    doc.save(str(docx_path))

    xlsx_path = src_dir / "ledger.xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Q4"
    ws.append(["Account", "Balance"])
    ws.append(["Treasury", 98000])
    wb.save(str(xlsx_path))

    db = SessionLocal()
    try:
        source = DataSource(
            name="Phase3 Test Source",
            source_type="local_folder",
            normalized_location=str(src_dir),
            status="active",
        )
        db.add(source)
        db.flush()

        assets = []
        for path, ext, cat in [
            (csv_path, ".csv", "tabular"),
            (docx_path, ".docx", "document"),
            (xlsx_path, ".xlsx", "tabular"),
        ]:
            asset = Asset(
                source_id=source.id,
                name=path.name,
                canonical_path=str(path),
                relative_path=path.name,
                extension=ext,
                mime_type="application/octet-stream",
                category=cat,
                is_supported=True,
                size_bytes=path.stat().st_size,
                fingerprint=f"fp-{path.name}",
                content_sha256=compute_file_sha256(path),
                triage_status="healthy",
                discovery_status="discovered",
            )
            db.add(asset)
            assets.append(asset)

        db.flush()
        csv_asset, docx_asset, _ = assets

        recovery_target = tmp_path / "recovered" / "invoices_copy.csv"
        quarantine_target = tmp_path / "quarantine" / "policy.docx"

        item_copy = RecoveryManifestItem(
            source_id=source.id,
            asset_id=csv_asset.id,
            action_type="copy",
            target_path=str(recovery_target),
            status="approved",
            notes="Safe copy test",
        )
        item_quarantine = RecoveryManifestItem(
            source_id=source.id,
            asset_id=docx_asset.id,
            action_type="quarantine",
            target_path=str(quarantine_target),
            status="planned",
            notes="Sensitive file quarantine",
        )
        db.add_all([item_copy, item_quarantine])
        db.commit()

        source_id = source.id
        csv_asset_id = csv_asset.id
        docx_asset_id = docx_asset.id
    finally:
        db.close()

    # 1. Batch extract source
    res = client.post(f"/api/v1/sources/{source_id}/extract", json={})
    assert res.status_code == 200
    data = res.json()
    assert data["processed_count"] == 3
    assert data["extracted_count"] == 3
    assert data["failed_count"] == 0

    # 2. Check tabular summary on CSV extraction
    ext_res = client.get(f"/api/v1/assets/{csv_asset_id}/extraction")
    assert ext_res.status_code == 200
    ext_data = ext_res.json()
    assert ext_data["status"] == "extracted"
    assert ext_data["tabular_summary_json"]["headers"] == ["invoice_id", "vendor", "amount"]
    assert ext_data["tabular_summary_json"]["row_count"] == 1

    # 3. Full-text search inside DOCX via FTS5
    search_res = client.get("/api/v1/search/content", params={"q": "Playbook Bareilly"})
    assert search_res.status_code == 200
    search_data = search_res.json()
    assert search_data["total"] == 1
    assert search_data["items"][0]["asset_id"] == docx_asset_id

    # 4. Dry-run execution (must NOT write files)
    dry_res = client.post(
        "/api/v1/recovery/execute",
        json={"source_id": source_id, "dry_run": True},
    )
    assert dry_res.status_code == 200
    dry_data = dry_res.json()
    assert dry_data["dry_run"] is True
    assert dry_data["succeeded_count"] == 2
    assert not recovery_target.exists()
    assert not quarantine_target.exists()

    # 5. Live execution (copies non-destructively + verifies SHA-256)
    live_res = client.post(
        "/api/v1/recovery/execute",
        json={"source_id": source_id, "dry_run": False},
    )
    assert live_res.status_code == 200
    live_data = live_res.json()
    assert live_data["succeeded_count"] == 2
    assert all(item["hash_verified"] is True for item in live_data["results"])
    assert recovery_target.exists()
    assert quarantine_target.exists()
    assert csv_path.exists()  # original untouched

    # 6. Audit logs recorded for both dry-run and live runs
    audit_res = client.get("/api/v1/recovery/audit/logs", params={"source_id": source_id})
    assert audit_res.status_code == 200
    assert audit_res.json()["total"] == 4

    # 7. Verify quarantined asset triage updated
    db = SessionLocal()
    try:
        refreshed = db.get(Asset, docx_asset_id)
        assert refreshed is not None
        assert refreshed.triage_status == "quarantined"
    finally:
        db.close()

    engine.dispose()