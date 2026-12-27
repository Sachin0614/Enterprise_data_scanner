from typing import Any, Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response, status
from fastapi.responses import HTMLResponse, PlainTextResponse
from sqlalchemy.orm import Session

try:
    from app.api.deps import get_db
except ImportError:
    from app.db.session import get_db

from app.core.rbac import AuthContext, require_permission, resolve_auth_context
from app.schemas.compliance import (
    ExecutiveRiskDashboardResponse,
    PiiScanRequest,
    PiiScanResponse,
    PolicyRuleCreate,
    PolicyRuleResponse,
    PolicyRuleUpdate,
    QueueQuarantineRequest,
    QueueQuarantineResponse,
    SensitiveFindingPageResponse,
    SensitiveFindingResponse,
    SensitiveFindingStatusUpdate,
)
from app.schemas.jobs import (
    AuthStatusResponse,
    BackgroundJobCreateRequest,
    BackgroundJobPageResponse,
    BackgroundJobResponse,
)
from app.services.compliance_service import ComplianceService
from app.services.job_service import BackgroundJobService
from app.services.phase6_service import Phase6Service
from app.services.report_service import ReportExportService

router = APIRouter()


# --- RBAC / Auth Status ---


@router.get(
    "/auth/status",
    response_model=AuthStatusResponse,
    tags=["Access Control"],
)
def get_auth_status(
    ctx: AuthContext = Depends(resolve_auth_context),
) -> AuthStatusResponse:
    return AuthStatusResponse(
        rbac_enabled=ctx.rbac_enabled,
        role=ctx.role,
        permissions=ctx.permissions,
    )


# --- Custom Policy Rules ---


@router.get(
    "/compliance/rules",
    response_model=list[PolicyRuleResponse],
    tags=["Compliance & Risk"],
)
def list_policy_rules(
    active_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> list[PolicyRuleResponse]:
    return ComplianceService(db).list_rules(active_only=active_only)


@router.post(
    "/compliance/rules",
    response_model=PolicyRuleResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Compliance & Risk"],
)
def create_policy_rule(
    payload: PolicyRuleCreate,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> PolicyRuleResponse:
    return ComplianceService(db).create_rule(payload)


@router.patch(
    "/compliance/rules/{rule_id}",
    response_model=PolicyRuleResponse,
    tags=["Compliance & Risk"],
)
def update_policy_rule(
    rule_id: str,
    payload: PolicyRuleUpdate,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> PolicyRuleResponse:
    return ComplianceService(db).update_rule(rule_id, payload)


@router.delete(
    "/compliance/rules/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    tags=["Compliance & Risk"],
)
def delete_policy_rule(
    rule_id: str,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> Response:
    ComplianceService(db).delete_rule(rule_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- PII & Secrets Compliance Scanning ---


@router.post(
    "/sources/{source_id}/compliance/scan",
    response_model=PiiScanResponse,
    tags=["Compliance & Risk"],
)
def scan_source_compliance(
    source_id: str,
    payload: PiiScanRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("scan")),
) -> PiiScanResponse:
    res = ComplianceService(db).scan_source(source_id, payload or PiiScanRequest())
    if (res.critical_count + res.high_count) > 0:
        Phase6Service(db).dispatch_event_async(
            "pii_high_risk",
            {
                "source_id": source_id,
                "critical_count": res.critical_count,
                "high_count": res.high_count,
                "findings_created": res.findings_created,
                "assets_flagged": res.assets_flagged,
            },
        )
    return res


@router.get(
    "/compliance/findings",
    response_model=SensitiveFindingPageResponse,
    tags=["Compliance & Risk"],
)
def list_sensitive_findings(
    source_id: str | None = Query(default=None),
    asset_id: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    finding_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> SensitiveFindingPageResponse:
    return ComplianceService(db).list_findings(
        source_id=source_id,
        asset_id=asset_id,
        severity=severity,
        finding_type=finding_type,
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )


@router.patch(
    "/compliance/findings/{finding_id}",
    response_model=SensitiveFindingResponse,
    tags=["Compliance & Risk"],
)
def update_sensitive_finding(
    finding_id: str,
    payload: SensitiveFindingStatusUpdate,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("write_policy")),
) -> SensitiveFindingResponse:
    return ComplianceService(db).update_finding_status(finding_id, payload.status)


@router.post(
    "/compliance/assets/{asset_id}/quarantine",
    response_model=QueueQuarantineResponse,
    tags=["Compliance & Risk"],
)
def queue_asset_for_quarantine(
    asset_id: str,
    payload: QueueQuarantineRequest,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("scan")),
) -> QueueQuarantineResponse:
    return ComplianceService(db).queue_asset_quarantine(asset_id, payload)


# --- Executive Risk Dashboard ---


@router.get(
    "/compliance/risk-dashboard",
    response_model=ExecutiveRiskDashboardResponse,
    tags=["Compliance & Risk"],
)
def get_executive_risk_dashboard(
    source_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> ExecutiveRiskDashboardResponse:
    return ComplianceService(db).get_risk_dashboard(source_id=source_id)


# --- Background Job Queue ---


@router.post(
    "/jobs",
    response_model=BackgroundJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    tags=["Background Jobs"],
)
def create_background_job(
    payload: BackgroundJobCreateRequest,
    run_inline: bool = Query(default=False),
    db: Session = Depends(get_db),
    ctx: AuthContext = Depends(require_permission("manage_jobs")),
) -> BackgroundJobResponse:
    if (
        payload.job_type == "recovery_execute"
        and "execute_recovery" not in ctx.permissions
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{ctx.role}' does not have 'execute_recovery' permission.",
        )
    return BackgroundJobService(db).enqueue_job(
        payload,
        created_by=ctx.role,
        run_inline=run_inline,
    )


@router.get(
    "/jobs",
    response_model=BackgroundJobPageResponse,
    tags=["Background Jobs"],
)
def list_background_jobs(
    source_id: str | None = Query(default=None),
    job_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> BackgroundJobPageResponse:
    return BackgroundJobService(db).list_jobs(
        source_id=source_id,
        job_type=job_type,
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )


@router.delete(
    "/jobs",
    tags=["Background Jobs"],
)
def clear_finished_background_jobs(
    source_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("manage_jobs")),
) -> dict[str, int]:
    deleted = BackgroundJobService(db).clear_finished_jobs(source_id=source_id)
    return {"deleted_count": deleted}


@router.get(
    "/jobs/{job_id}",
    response_model=BackgroundJobResponse,
    tags=["Background Jobs"],
)
def get_background_job(
    job_id: str,
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("read")),
) -> BackgroundJobResponse:
    return BackgroundJobService(db).get_job(job_id)


# --- Audit & Compliance Report Exporters ---


@router.get(
    "/reports/compliance/json",
    tags=["Reports"],
)
def export_compliance_json(
    source_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("export_reports")),
) -> dict[str, Any]:
    return ReportExportService(db).build_report_payload(source_id=source_id)


@router.get(
    "/reports/compliance/csv",
    response_class=PlainTextResponse,
    tags=["Reports"],
)
def export_compliance_csv(
    source_id: str | None = Query(default=None),
    section: Literal["findings", "audit"] = Query(default="findings"),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("export_reports")),
) -> PlainTextResponse:
    csv_body = ReportExportService(db).export_csv(
        source_id=source_id,
        section=section,
    )
    return PlainTextResponse(
        content=csv_body,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="compliance_{section}_report.csv"'
        },
    )


@router.get(
    "/reports/compliance/html",
    response_class=HTMLResponse,
    tags=["Reports"],
)
def export_compliance_html(
    source_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _ctx: AuthContext = Depends(require_permission("export_reports")),
) -> HTMLResponse:
    html_body = ReportExportService(db).export_html(source_id=source_id)
    return HTMLResponse(content=html_body)