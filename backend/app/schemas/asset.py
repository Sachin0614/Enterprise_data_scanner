from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


TriageStatus = Literal["healthy", "flagged", "quarantined", "corrupted"]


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
    content_sha256: str | None = None
    triage_status: str = "healthy"
    triage_reason: str | None = None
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
    flagged_assets: int = 0
    duplicate_groups: int = 0


class AssetTriageUpdateRequest(BaseModel):
    triage_status: TriageStatus
    triage_reason: str | None = Field(default=None, max_length=1000)


class DuplicateGroupResponse(BaseModel):
    content_sha256: str
    file_count: int
    total_size_bytes: int
    wasted_bytes: int
    sample_name: str
    assets: list[AssetSummaryResponse] = Field(default_factory=list)