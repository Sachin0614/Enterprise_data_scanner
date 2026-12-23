from datetime import datetime
from pydantic import BaseModel, ConfigDict


class ScanErrorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    scan_run_id: str
    source_id: str
    target_path: str
    error_stage: str
    error_code: str
    error_message: str
    occurred_at: datetime


class ScanRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_id: str
    source_name: str = ""
    scan_type: str
    status: str
    total_discovered: int
    supported_count: int
    unsupported_count: int
    error_count: int
    started_at: datetime
    finished_at: datetime | None