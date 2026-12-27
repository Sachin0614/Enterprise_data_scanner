from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


JobType = Literal["scan", "extract", "pii_scan", "recovery_execute"]


class BackgroundJobCreateRequest(BaseModel):
    job_type: JobType
    source_id: str | None = None
    params: dict[str, Any] = Field(default_factory=dict)


class BackgroundJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_type: str
    source_id: str | None = None
    status: str
    progress_pct: int
    payload_json: dict[str, Any]
    result_json: dict[str, Any] | None = None
    error_message: str | None = None
    created_by: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None


class BackgroundJobPageResponse(BaseModel):
    items: list[BackgroundJobResponse]
    total: int
    page: int
    page_size: int


class AuthStatusResponse(BaseModel):
    rbac_enabled: bool
    role: str
    permissions: list[str]