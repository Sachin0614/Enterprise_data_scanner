from pathlib import Path
from fastapi.testclient import TestClient


def test_end_to_end_discovery_rescan_and_inventory_queries(
    client: TestClient, sample_folder: Path
) -> None:
    # 1. Register folder
    create_resp = client.post(
        "/api/v1/sources",
        json={"name": "Finance Drive", "source_type": "local_folder", "root_path": str(sample_folder)},
    )
    assert create_resp.status_code == 201
    source_id = create_resp.json()["id"]

    # 2. First discovery scan
    scan_resp = client.post(f"/api/v1/sources/{source_id}/scan")
    assert scan_resp.status_code == 200
    scan_data = scan_resp.json()
    assert scan_data["status"] == "completed"
    assert scan_data["total_discovered"] == 11
    assert scan_data["supported_count"] == 7
    assert scan_data["unsupported_count"] == 4

    # 3. Query supported assets & inspect metadata detail
    supported_resp = client.get("/api/v1/assets", params={"is_supported": "true", "search": "budget"})
    assert supported_resp.status_code == 200
    supported_items = supported_resp.json()["items"]
    assert len(supported_items) == 1
    asset_id = supported_items[0]["id"]

    detail_resp = client.get(f"/api/v1/assets/{asset_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["name"] == "budget.xlsx"
    assert detail["category"] == "tabular"
    assert detail["fingerprint"] != ""
    assert detail["metadata_json"]["signature_match"] is True

    # 4. Mutate test directory: add a new file and delete an existing one
    (sample_folder / "new_sheet.csv").write_text("k,v\n1,2\n", encoding="utf-8")
    (sample_folder / "sales.csv").unlink()

    # 5. Rescan: verify idempotent upsert (no duplicates) & missing file tracking
    rescan_resp = client.post(f"/api/v1/sources/{source_id}/scan")
    assert rescan_resp.status_code == 200
    assert rescan_resp.json()["total_discovered"] == 11

    summary_resp = client.get("/api/v1/assets/summary")
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["total_assets"] == 12
    assert summary["missing_assets"] == 1

    missing_resp = client.get("/api/v1/assets", params={"discovery_status": "missing"})
    assert missing_resp.status_code == 200
    assert missing_resp.json()["items"][0]["name"] == "sales.csv"