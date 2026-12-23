from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.recovery import (
    RecoveryManifestCreateRequest,
    RecoveryManifestItemResponse,
    RecoveryManifestUpdateRequest,
)
from app.services.recovery_service import RecoveryService

router = APIRouter(prefix="/recovery", tags=["Recovery Manifest"])


@router.post("", response_model=RecoveryManifestItemResponse, status_code=status.HTTP_201_CREATED)
def create_manifest_item(
    payload: RecoveryManifestCreateRequest,
    db: Session = Depends(get_db),
) -> RecoveryManifestItemResponse:
    return RecoveryService(db).create_item(payload)


@router.get("", response_model=PaginatedResponse[RecoveryManifestItemResponse])
def list_manifest_items(
    source_id: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedResponse[RecoveryManifestItemResponse]:
    items, total = RecoveryService(db).list_items(
        source_id=source_id,
        status=status_filter,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/export/json")
def export_manifest_json(
    source_id: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> JSONResponse:
    rows = RecoveryService(db).export_json(source_id=source_id, status=status_filter)
    return JSONResponse(
        content={"count": len(rows), "items": rows},
        headers={"Content-Disposition": 'attachment; filename="recovery_manifest.json"'},
    )


@router.get("/export/csv")
def export_manifest_csv(
    source_id: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> Response:
    csv_body = RecoveryService(db).export_csv(source_id=source_id, status=status_filter)
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="recovery_manifest.csv"'},
    )


@router.get("/{item_id}", response_model=RecoveryManifestItemResponse)
def get_manifest_item(
    item_id: str,
    db: Session = Depends(get_db),
) -> RecoveryManifestItemResponse:
    return RecoveryService(db).get_item(item_id)


@router.patch("/{item_id}", response_model=RecoveryManifestItemResponse)
def update_manifest_item(
    item_id: str,
    payload: RecoveryManifestUpdateRequest,
    db: Session = Depends(get_db),
) -> RecoveryManifestItemResponse:
    return RecoveryService(db).update_item(item_id, payload)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_manifest_item(
    item_id: str,
    db: Session = Depends(get_db),
) -> Response:
    RecoveryService(db).delete_item(item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)