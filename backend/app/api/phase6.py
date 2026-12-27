from typing import Any

from fastapi import APIRouter, Body, Depends, Query, Response, status
from sqlalchemy.orm import Session

try:
    from app.api.deps import get_db
except ImportError:
    from app.db.session import get_db

from app.core.rbac import AuthContext, require_permission
from app.schemas.phase6 import (
    NetworkProbeRequest,
    NetworkProbeResponse,
    NetworkSourceCreateRequest,
    NetworkSourceResponse,
    SystemReadinessResponse,
    WebhookDispatchResult,
    WebhookEndpointCreate,
    WebhookEndpointResponse,
    WebhookEndpointUpdate,
    WebhookEventType,
)
from app.services.phase6_service import Phase6Service

router = APIRouter()


# --- Network Folder / SMB / UNC Probing & Registration ---


@router.post(
    "/sources/network/probe",
    response_model=NetworkProbeResponse,
    tags=["Network Shares"],
)
def probe_network_share(
    payload: NetworkProbeRequest,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("scan")),
) -> NetworkProbeResponse:
    return Phase6Service(db).probe_location(payload)


@router.get(
    "/sources/connectivity",
    response_model=list[NetworkSourceResponse],
    tags=["Network Shares"],
)
def list_source_connectivity(
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> list[NetworkSourceResponse]:
    return Phase6Service(db).list_source_connectivity()


@router.post(
    "/sources/network",
    response_model=NetworkSourceResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Network Shares"],
)
def register_network_source(
    payload: NetworkSourceCreateRequest,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("scan")),
) -> NetworkSourceResponse:
    return Phase6Service(db).create_network_source(payload)


@router.post(
    "/sources/{source_id}/probe",
    response_model=NetworkSourceResponse,
    tags=["Network Shares"],
)
def probe_registered_source(
    source_id: str,
    timeout_seconds: int | None = Query(default=None, ge=1, le=30),
    max_retries: int = Query(default=1, ge=0, le=5),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("scan")),
) -> NetworkSourceResponse:
    return Phase6Service(db).probe_existing_source(
        source_id,
        timeout_seconds=timeout_seconds,
        max_retries=max_retries,
    )


# --- Webhook Integrations ---


@router.get(
    "/integrations/webhooks",
    response_model=list[WebhookEndpointResponse],
    tags=["Webhooks & Integrations"],
)
def list_webhook_endpoints(
    active_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> list[WebhookEndpointResponse]:
    return Phase6Service(db).list_webhooks(active_only=active_only)


@router.post(
    "/integrations/webhooks",
    response_model=WebhookEndpointResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Webhooks & Integrations"],
)
def create_webhook_endpoint(
    payload: WebhookEndpointCreate,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> WebhookEndpointResponse:
    return Phase6Service(db).create_webhook(payload)


@router.patch(
    "/integrations/webhooks/{webhook_id}",
    response_model=WebhookEndpointResponse,
    tags=["Webhooks & Integrations"],
)
def update_webhook_endpoint(
    webhook_id: str,
    payload: WebhookEndpointUpdate,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> WebhookEndpointResponse:
    return Phase6Service(db).update_webhook(webhook_id, payload)


@router.delete(
    "/integrations/webhooks/{webhook_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    tags=["Webhooks & Integrations"],
)
def delete_webhook_endpoint(
    webhook_id: str,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> Response:
    Phase6Service(db).delete_webhook(webhook_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/integrations/webhooks/{webhook_id}/test",
    response_model=WebhookDispatchResult,
    tags=["Webhooks & Integrations"],
)
def test_webhook_endpoint(
    webhook_id: str,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> WebhookDispatchResult:
    return Phase6Service(db).test_webhook(webhook_id)


@router.post(
    "/integrations/webhooks/dispatch",
    response_model=list[WebhookDispatchResult],
    tags=["Webhooks & Integrations"],
)
def dispatch_webhook_event(
    event_type: WebhookEventType = Body(..., embed=True),
    data: dict[str, Any] = Body(default_factory=dict, embed=True),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> list[WebhookDispatchResult]:
    return Phase6Service(db).dispatch_event(event_type, data)


# --- System & Integration Readiness ---


@router.get(
    "/system/readiness",
    response_model=SystemReadinessResponse,
    tags=["System"],
)
def get_system_readiness(
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> SystemReadinessResponse:
    return Phase6Service(db).get_system_readiness()