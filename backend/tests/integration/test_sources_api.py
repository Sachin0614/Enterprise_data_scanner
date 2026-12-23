from pathlib import Path
from fastapi.testclient import TestClient


def test_source_validation_and_crud_lifecycle(client: TestClient, sample_folder: Path) -> None:
    # 1. Health endpoint
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. Reject non-existent path
    bad_validate = client.post(
        "/api/v1/sources/validate",
        json={"source_type": "local_folder", "root_path": str(sample_folder / "does_not_exist")},
    )
    assert bad_validate.status_code == 200
    assert bad_validate.json()["is_valid"] is False

    # 3. Reject file path passed as folder
    file_path = sample_folder / "sales.csv"
    bad_create = client.post(
        "/api/v1/sources",
        json={"name": "Invalid File", "source_type": "local_folder", "root_path": str(file_path)},
    )
    assert bad_create.status_code == 400

    # 4. Register valid folder
    create_resp = client.post(
        "/api/v1/sources",
        json={"name": "Enterprise Sample", "source_type": "local_folder", "root_path": str(sample_folder)},
    )
    assert create_resp.status_code == 201
    source_id = create_resp.json()["id"]

    # 5. Reject duplicate registration of same folder
    dup_resp = client.post(
        "/api/v1/sources",
        json={"name": "Duplicate Sample", "source_type": "local_folder", "root_path": str(sample_folder)},
    )
    assert dup_resp.status_code == 409

    # 6. Delete source from catalog without touching files on disk
    del_resp = client.delete(f"/api/v1/sources/{source_id}")
    assert del_resp.status_code == 204
    assert file_path.exists() is True