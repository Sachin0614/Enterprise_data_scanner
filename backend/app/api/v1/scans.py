from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.scan import ScanErrorResponse, ScanRunResponse
from app.services.scan_service import ScanService

router = APIRouter(prefix="/scans", tags=["Scans"])


@router.get("", response_model=list[ScanRunResponse])
def list_scans(
    source_id: str | None = None,
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[ScanRunResponse]:
    return ScanService(db).list_scans(source_id=source_id, limit=limit, offset=offset)


@router.get("/errors/recent", response_model=PaginatedResponse[ScanErrorResponse])
def list_recent_errors(
    source_id: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ScanErrorResponse]:
    offset = (page - 1) * page_size
    items, total = ScanService(db).list_recent_errors(
        source_id=source_id, limit=page_size, offset=offset
    )
    return PaginatedResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/{scan_id}", response_model=ScanRunResponse)
def get_scan(scan_id: str, db: Session = Depends(get_db)) -> ScanRunResponse:
    return ScanService(db).get_scan(scan_id)


@router.get("/{scan_id}/errors", response_model=PaginatedResponse[ScanErrorResponse])
def get_scan_errors(
    scan_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ScanErrorResponse]:
    offset = (page - 1) * page_size
    items, total = ScanService(db).get_scan_errors(scan_id, limit=page_size, offset=offset)
    return PaginatedResponse(items=items, total=total, page=page, page_size=page_size)