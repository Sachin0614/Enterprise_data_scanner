from fastapi import APIRouter, Body, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

try:
    from app.api.deps import get_db
except ImportError:
    from app.db.session import get_db

from app.schemas.extraction import (
    AssetExtractionResponse,
    ContentSearchHitResponse,
    ExtractionRunRequest,
    ExtractionRunResponse,
)
from app.schemas.recovery_execution import (
    RecoveryAuditLogResponse,
    RecoveryExecuteRequest,
    RecoveryExecuteResponse,
)
from app.services.extraction_service import ExtractionService
from app.services.recovery_execution_service import RecoveryExecutionService

router = APIRouter(tags=["phase3"])


class ContentSearchPageResponse(BaseModel):
    items: list[ContentSearchHitResponse]
    total: int
    page: int
    page_size: int


class RecoveryAuditPageResponse(BaseModel):
    items: list[RecoveryAuditLogResponse]
    total: int
    page: int
    page_size: int


@router.post(
    "/sources/{source_id}/extract",
    response_model=ExtractionRunResponse,
)
def extract_source_assets(
    source_id: str,
    payload: ExtractionRunRequest | None = Body(default=None),
    db: Session = Depends(get_db),
) -> ExtractionRunResponse:
    req = payload or ExtractionRunRequest()
    return ExtractionService(db).extract_source(
        source_id,
        force_reextract=req.force_reextract,
        max_files=req.max_files,
    )


@router.post(
    "/assets/{asset_id}/extract",
    response_model=AssetExtractionResponse,
)
def extract_single_asset(
    asset_id: str,
    db: Session = Depends(get_db),
) -> AssetExtractionResponse:
    return ExtractionService(db).extract_asset(asset_id)


@router.get(
    "/assets/{asset_id}/extraction",
    response_model=AssetExtractionResponse | None,
)
def get_asset_extraction(
    asset_id: str,
    db: Session = Depends(get_db),
) -> AssetExtractionResponse | None:
    return ExtractionService(db).get_asset_extraction(asset_id)


@router.get(
    "/search/content",
    response_model=ContentSearchPageResponse,
)
def search_extracted_content(
    q: str = Query(..., min_length=1),
    source_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> ContentSearchPageResponse:
    items, total = ExtractionService(db).search_content(
        q,
        source_id=source_id,
        category=category,
        page=page,
        page_size=page_size,
    )
    return ContentSearchPageResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/recovery/execute",
    response_model=RecoveryExecuteResponse,
)
def execute_recovery_manifest(
    payload: RecoveryExecuteRequest,
    db: Session = Depends(get_db),
) -> RecoveryExecuteResponse:
    return RecoveryExecutionService(db).execute(payload)


@router.get(
    "/recovery/audit/logs",
    response_model=RecoveryAuditPageResponse,
)
def list_recovery_audit_logs(
    source_id: str | None = Query(default=None),
    manifest_item_id: str | None = Query(default=None),
    dry_run: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> RecoveryAuditPageResponse:
    items, total = RecoveryExecutionService(db).list_audit_logs(
        source_id=source_id,
        manifest_item_id=manifest_item_id,
        dry_run=dry_run,
        page=page,
        page_size=page_size,
    )
    return RecoveryAuditPageResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )