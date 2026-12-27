from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


ProbeStatus = Literal[
    "reachable",
    "unreachable",
    "timeout",
    "permission_denied",
    "invalid_path",
]

WebhookEventType = Literal[
    "scan_completed",
    "pii_high_risk",
    "recovery_completed",
    "network_probe_failed",
    "test_ping",
]


class NetworkProbeRequest(BaseModel):
    location: str = Field(..., min_length=2, max_length=2000)
    timeout_seconds: int = Field(default=5, ge=1, le=30)
    max_retries: int = Field(default=2, ge=0, le=5)
    sample_limit: int = Field(default=5, ge=0, le=25)


class NetworkProbeResponse(BaseModel):
    raw_location: str
    normalized_location: str
    is_unc_path: bool
    reachable: bool
    readable: bool
    status: ProbeStatus
    latency_ms: int
    attempts: int
    sample_entries: list[str] = Field(default_factory=list)
    error_message: str | None = None
    checked_at: datetime


class NetworkSourceCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    location: str = Field(..., min_length=2, max_length=2000)
    probe_timeout_seconds: int = Field(default=5, ge=1, le=30)
    verify_connectivity: bool = True
    ignore_patterns: list[str] | None = None
    max_depth: int | None = Field(default=None, ge=0, le=100)
    max_file_size_bytes: int | None = Field(default=None, ge=1)
    config: dict[str, Any] = Field(default_factory=dict)


class NetworkSourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    source_type: str
    normalized_location: str
    status: str
    probe_timeout_seconds: int
    last_probe_status: str | None = None
    last_probe_latency_ms: int | None = None
    last_probed_at: datetime | None = None
    last_probe_error: str | None = None
    probe: NetworkProbeResponse | None = None


class WebhookEndpointCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    target_url: str = Field(..., min_length=8, max_length=2000)
    events: list[WebhookEventType] = Field(
        default_factory=lambda: [
            "scan_completed",
            "pii_high_risk",
            "recovery_completed",
        ]
    )
    secret_header: str | None = Field(default="X-EDS-Token", max_length=128)
    secret_token: str | None = Field(default=None, max_length=256)
    timeout_seconds: int = Field(default=5, ge=1, le=30)
    is_active: bool = True


class WebhookEndpointUpdate(BaseModel):
    target_url: str | None = Field(default=None, min_length=8, max_length=2000)
    events: list[WebhookEventType] | None = None
    secret_header: str | None = Field(default=None, max_length=128)
    secret_token: str | None = Field(default=None, max_length=256)
    timeout_seconds: int | None = Field(default=None, ge=1, le=30)
    is_active: bool | None = None


class WebhookEndpointResponse(BaseModel):
    id: str
    name: str
    target_url: str
    events: list[str]
    secret_header: str | None = None
    has_secret_token: bool
    timeout_seconds: int
    is_active: bool
    last_status_code: int | None = None
    last_error: str | None = None
    last_triggered_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class WebhookDispatchResult(BaseModel):
    endpoint_id: str
    endpoint_name: str
    event_type: str
    delivered: bool
    status_code: int | None = None
    latency_ms: int
    error_message: str | None = None


class SystemReadinessResponse(BaseModel):
    status: Literal["ready", "degraded"]
    app_version: str
    database_ok: bool
    alembic_revision: str | None = None
    rbac_enabled: bool
    total_sources: int
    network_sources: int
    active_webhooks: int
    active_policy_rules: int
    openapi_url: str
    checked_at: datetime