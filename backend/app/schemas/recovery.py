from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


RecoveryActionType = Literal["copy", "quarantine", "restore", "verify"]
RecoveryItemStatus = Literal["planned", "approved", "completed", "skipped", "failed"]


class RecoveryManifestCreateRequest(BaseModel):
    source_id: str = Field(..., min_length=1)
    asset_id: str = Field(..., min_length=1)
    action_type: RecoveryActionType = "copy"
    target_path: str = Field(..., min_length=1)
    notes: str | None = Field(default=None, max_length=1000)


class RecoveryManifestUpdateRequest(BaseModel):
    status: RecoveryItemStatus
    target_path: str | None = Field(default=None, min_length=1)
    notes: str | None = Field(default=None, max_length=1000)


class RecoveryManifestItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_id: str
    asset_id: str
    asset_name: str = ""
    canonical_path: str = ""
    size_bytes: int = 0
    content_sha256: str | None = None
    action_type: str
    target_path: str
    status: str
    notes: str | None = None
    created_at: datetime
    updated_at: datetime