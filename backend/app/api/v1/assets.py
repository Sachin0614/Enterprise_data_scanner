from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.asset import (
    AssetDetailResponse,
    AssetInventorySummary,
    AssetSummaryResponse,
    AssetTriageUpdateRequest,
    DuplicateGroupResponse,
)
from app.schemas.common import PaginatedResponse
from app.services.asset_service import AssetService

router = APIRouter(prefix="/assets", tags=["Assets"])


@router.get("/summary", response_model=AssetInventorySummary)
def get_inventory_summary(
    source_id: str | None = None,
    db: Session = Depends(get_db),
) -> AssetInventorySummary:
    return AssetService(db).get_summary(source_id=source_id)


@router.get("/duplicates", response_model=PaginatedResponse[DuplicateGroupResponse])
def list_duplicate_groups(
    source_id: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedResponse[DuplicateGroupResponse]:
    items, total = AssetService(db).list_duplicate_groups(
        source_id=source_id,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("", response_model=PaginatedResponse[AssetSummaryResponse])
def list_assets(
    search: str | None = None,
    source_id: str | None = None,
    category: str | None = None,
    is_supported: bool | None = None,
    discovery_status: str | None = None,
    triage_status: str | None = None,
    content_sha256: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AssetSummaryResponse]:
    items, total = AssetService(db).list_assets(
        search=search,
        source_id=source_id,
        category=category,
        is_supported=is_supported,
        discovery_status=discovery_status,
        triage_status=triage_status,
        content_sha256=content_sha256,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/{asset_id}", response_model=AssetDetailResponse)
def get_asset_detail(asset_id: str, db: Session = Depends(get_db)) -> AssetDetailResponse:
    return AssetService(db).get_asset_detail(asset_id)


@router.patch("/{asset_id}/triage", response_model=AssetDetailResponse)
def update_asset_triage(
    asset_id: str,
    payload: AssetTriageUpdateRequest,
    db: Session = Depends(get_db),
) -> AssetDetailResponse:
    return AssetService(db).update_triage(asset_id, payload)