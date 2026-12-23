from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict


class AssetSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_id: str
    source_name: str
    source_type: str
    asset_type: str
    name: str
    canonical_path: str
    relative_path: str
    extension: str
    mime_type: str
    category: str
    is_supported: bool
    size_bytes: int
    discovery_status: str
    source_modified_at: datetime | None
    discovered_at: datetime
    updated_at: datetime


class AssetDetailResponse(AssetSummaryResponse):
    last_scan_run_id: str | None
    source_created_at: datetime | None
    fingerprint: str
    metadata_json: dict[str, Any]


class AssetInventorySummary(BaseModel):
    total_assets: int
    supported_assets: int
    unsupported_assets: int
    missing_assets: int
    total_errors: int