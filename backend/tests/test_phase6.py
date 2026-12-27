from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import threading

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.phase4_5 import get_db as phase4_5_get_db
from app.api.phase4_5 import router as phase4_5_router
from app.api.phase6 import get_db, router as phase6_router
from app.db.base import Base
from app.engine.network_probe import normalize_network_location
from app.main import create_app


def _build_test_env(tmp_path: Path, db_name: str = "phase6_test.db"):
    db_file = tmp_path / db_name
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    app = FastAPI()
    app.include_router(phase4_5_router, prefix="/api/v1")
    app.include_router(phase6_router, prefix="/api/v1")

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[phase4_5_get_db] = override_get_db
    return TestClient(app), TestingSessionLocal, engine


def test_unc_and_smb_path_normalization():
    norm1, is_unc1, err1 = normalize_network_location("smb://fileserver01/finance/2026")
    assert norm1 == r"\\fileserver01\finance\2026"
    assert is_unc1 is True
    assert err1 is None

    norm2, is_unc2, err2 = normalize_network_location("//nas-prod/hr-docs/")
    assert norm2 == r"\\nas-prod\hr-docs"
    assert is_unc2 is True
    assert err2 is None

    _norm3, is_unc3, err3 = normalize_network_location(r"\\onlyserver")
    assert is_unc3 is True
    assert err3 is not None


def test_phase6_network_probe_webhooks_and_readiness(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("EDS_RBAC_ENABLED", "false")
    monkeypatch.setenv("EDS_ALLOW_PRIVATE_WEBHOOKS", "true")

    client, _SessionLocal, engine = _build_test_env(tmp_path)

    # Create a simulated mounted network folder
    share_dir = tmp_path / "mounted_smb_share"
    share_dir.mkdir()
    (share_dir / "q4_payroll.xlsx").write_text("dummy", encoding="utf-8")
    (share_dir / "vendor_contracts.pdf").write_text("dummy", encoding="utf-8")

    # 1. Pre-flight probe on reachable directory
    probe_ok = client.post(
        "/api/v1/sources/network/probe",
        json={
            "location": str(share_dir),
            "timeout_seconds": 3,
            "max_retries": 0,
            "sample_limit": 5,
        },
    )
    assert probe_ok.status_code == 200
    p_data = probe_ok.json()
    assert p_data["reachable"] is True
    assert p_data["readable"] is True
    assert p_data["status"] == "reachable"
    assert len(p_data["sample_entries"]) == 2

    # 2. Probe on invalid UNC path -> invalid_path
    probe_bad = client.post(
        "/api/v1/sources/network/probe",
        json={"location": r"\\incomplete_host", "timeout_seconds": 2, "max_retries": 0},
    )
    assert probe_bad.status_code == 200
    assert probe_bad.json()["status"] == "invalid_path"
    assert probe_bad.json()["reachable"] is False

    # 3. Register verified network_share source
    reg_res = client.post(
        "/api/v1/sources/network",
        json={
            "name": "Finance Mounted Share",
            "location": str(share_dir),
            "probe_timeout_seconds": 4,
            "verify_connectivity": True,
        },
    )
    assert reg_res.status_code == 201, reg_res.text
    src_data = reg_res.json()
    assert src_data["source_type"] == "network_share"
    assert src_data["last_probe_status"] == "reachable"
    source_id = src_data["id"]

    # 4. Duplicate registration -> 409 Conflict
    dup_res = client.post(
        "/api/v1/sources/network",
        json={
            "name": "Duplicate Finance Share",
            "location": str(share_dir),
            "verify_connectivity": False,
        },
    )
    assert dup_res.status_code == 409

    # 5. Re-probe registered source & confirm persisted connectivity endpoint
    reprobe = client.post(f"/api/v1/sources/{source_id}/probe")
    assert reprobe.status_code == 200
    assert reprobe.json()["status"] == "active"
    assert reprobe.json()["probe"]["reachable"] is True

    conn_list = client.get("/api/v1/sources/connectivity")
    assert conn_list.status_code == 200
    items = conn_list.json()
    assert len(items) == 1
    assert items[0]["id"] == source_id
    assert items[0]["last_probe_status"] == "reachable"
    assert items[0]["last_probe_latency_ms"] is not None

    # 6. Spin up local HTTP receiver to test live webhook delivery + secret header
    received_requests: list[dict] = []

    class _ReceiverHandler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length).decode("utf-8")
            received_requests.append(
                {
                    "token": self.headers.get("X-SIEM-Key"),
                    "user_agent": self.headers.get("User-Agent"),
                    "body": json.loads(raw_body),
                }
            )
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok":true}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), _ReceiverHandler)
    port = server.server_address[1]
    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()

    try:
        wh_res = client.post(
            "/api/v1/integrations/webhooks",
            json={
                "name": "Local SIEM Hook",
                "target_url": f"http://127.0.0.1:{port}/ingest",
                "events": ["scan_completed", "pii_high_risk"],
                "secret_header": "X-SIEM-Key",
                "secret_token": "super-secret-siem-token",
                "timeout_seconds": 3,
            },
        )
        assert wh_res.status_code == 201, wh_res.text
        wh_data = wh_res.json()
        assert wh_data["has_secret_token"] is True
        assert "secret_token" not in wh_data
        webhook_id = wh_data["id"]

        # Test ping webhook
        ping_res = client.post(f"/api/v1/integrations/webhooks/{webhook_id}/test")
        assert ping_res.status_code == 200
        assert ping_res.json()["delivered"] is True
        assert ping_res.json()["status_code"] == 200

        # Dispatch subscribed event
        disp_res = client.post(
            "/api/v1/integrations/webhooks/dispatch",
            json={
                "event_type": "pii_high_risk",
                "data": {"source_id": source_id, "critical_count": 3},
            },
        )
        assert disp_res.status_code == 200
        assert len(disp_res.json()) == 1
        assert disp_res.json()[0]["delivered"] is True

        assert len(received_requests) == 2
        assert received_requests[0]["token"] == "super-secret-siem-token"
        assert "Phase" not in (received_requests[0]["user_agent"] or "")
        assert received_requests[0]["body"]["event_type"] == "test_ping"
        assert received_requests[1]["body"]["event_type"] == "pii_high_risk"

        # 7. System Readiness endpoint
        readiness = client.get("/api/v1/system/readiness")
        assert readiness.status_code == 200
        r_data = readiness.json()
        assert r_data["status"] == "ready"
        assert r_data["database_ok"] is True
        assert r_data["total_sources"] == 1
        assert r_data["network_sources"] == 1
        assert r_data["active_webhooks"] == 1

        # 8. Delete webhook cleanly
        del_wh = client.delete(f"/api/v1/integrations/webhooks/{webhook_id}")
        assert del_wh.status_code == 204
    finally:
        server.shutdown()
        server.server_close()

    engine.dispose()


def test_phase6_rbac_enforcement(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("EDS_RBAC_ENABLED", "true")
    monkeypatch.setenv("EDS_ADMIN_API_KEY", "phase6-admin")
    monkeypatch.setenv("EDS_AUDITOR_API_KEY", "phase6-auditor")

    client, _SessionLocal, engine = _build_test_env(tmp_path, db_name="phase6_rbac.db")

    auditor_headers = {"X-API-Key": "phase6-auditor"}
    assert client.get("/api/v1/system/readiness", headers=auditor_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/integrations/webhooks",
            headers=auditor_headers,
            json={
                "name": "Unauthorized Hook",
                "target_url": "http://127.0.0.1:9999/hook",
            },
        ).status_code
        == 403
    )

    engine.dispose()


def test_webhook_ssrf_guard(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("EDS_RBAC_ENABLED", "false")
    monkeypatch.setenv("EDS_ALLOW_PRIVATE_WEBHOOKS", "false")
    client, _SessionLocal, engine = _build_test_env(tmp_path, db_name="ssrf_test.db")

    r1 = client.post(
        "/api/v1/integrations/webhooks",
        json={"name": "Loopback Hook", "target_url": "http://127.0.0.1:8080/hook"},
    )
    assert r1.status_code == 400

    r2 = client.post(
        "/api/v1/integrations/webhooks",
        json={
            "name": "Metadata Hook",
            "target_url": "http://169.254.169.254/latest/meta-data/",
        },
    )
    assert r2.status_code == 400

    engine.dispose()


def test_clear_finished_jobs_endpoint(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("EDS_RBAC_ENABLED", "false")
    client, _SessionLocal, engine = _build_test_env(tmp_path, db_name="jobs_clear.db")

    create_res = client.post(
        "/api/v1/jobs?run_inline=true",
        json={"job_type": "recovery_execute", "params": {"dry_run": True}},
    )
    assert create_res.status_code == 202
    assert create_res.json()["status"] == "completed"

    clear_res = client.delete("/api/v1/jobs")
    assert clear_res.status_code == 200
    assert clear_res.json()["deleted_count"] == 1

    list_res = client.get("/api/v1/jobs")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 0

    engine.dispose()


def test_openapi_has_no_internal_phase_tags():
    schema = create_app().openapi()
    discovered_tags: set[str] = set()
    for path_item in schema.get("paths", {}).values():
        for operation in path_item.values():
            if isinstance(operation, dict):
                for tag in operation.get("tags", []):
                    discovered_tags.add(str(tag).lower())

    for forbidden in ("phase3", "phase4_5", "phase6"):
        assert forbidden not in discovered_tags