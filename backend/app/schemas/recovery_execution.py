from datetime import datetime

from pydantic import BaseModel, ConfigDict


class RecoveryExecuteRequest(BaseModel):
    source_id: str | None = None
    item_ids: list[str] | None = None
    dry_run: bool = True
    overwrite: bool = False
    only_approved: bool = False


class RecoveryExecutionItemResult(BaseModel):
    manifest_item_id: str
    asset_id: str
    asset_name: str
    action_type: str
    source_path: str
    target_path: str
    dry_run: bool
    status: str
    bytes_transferred: int
    expected_sha256: str | None = None
    actual_sha256: str | None = None
    hash_verified: bool | None = None
    message: str | None = None
    audit_log_id: str


class RecoveryExecuteResponse(BaseModel):
    dry_run: bool
    total_selected: int
    succeeded_count: int
    failed_count: int
    skipped_count: int
    results: list[RecoveryExecutionItemResult]


class RecoveryAuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    manifest_item_id: str | None = None
    source_id: str
    asset_id: str | None = None
    action_type: str
    dry_run: bool
    source_path: str
    target_path: str
    expected_sha256: str | None = None
    actual_sha256: str | None = None
    hash_verified: bool | None = None
    bytes_transferred: int
    status: str
    message: str | None = None
    executed_at: datetime