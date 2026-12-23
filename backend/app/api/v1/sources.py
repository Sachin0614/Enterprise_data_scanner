from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.scan import ScanRunResponse
from app.schemas.source import (
    SourceCreateRequest,
    SourceResponse,
    SourceRulesUpdateRequest,
    SourceValidateRequest,
    SourceValidationResponse,
)
from app.services.scan_service import ScanService
from app.services.source_service import SourceService

router = APIRouter(prefix="/sources", tags=["Sources"])


@router.post("/validate", response_model=SourceValidationResponse)
def validate_source(
    payload: SourceValidateRequest, db: Session = Depends(get_db)
) -> SourceValidationResponse:
    result = SourceService(db).validate_source(payload.source_type, payload.root_path)
    return SourceValidationResponse(
        is_valid=result.is_valid,
        normalized_location=result.normalized_location,
        message=result.message,
    )


@router.post("", response_model=SourceResponse, status_code=status.HTTP_201_CREATED)
def create_source(
    payload: SourceCreateRequest, db: Session = Depends(get_db)
) -> SourceResponse:
    return SourceService(db).create_source(payload)


@router.get("", response_model=list[SourceResponse])
def list_sources(
    source_type: str | None = None, db: Session = Depends(get_db)
) -> list[SourceResponse]:
    return SourceService(db).list_sources(source_type=source_type)


@router.get("/{source_id}", response_model=SourceResponse)
def get_source(source_id: str, db: Session = Depends(get_db)) -> SourceResponse:
    return SourceService(db).get_source(source_id)


@router.put("/{source_id}/rules", response_model=SourceResponse)
def update_source_rules(
    source_id: str,
    payload: SourceRulesUpdateRequest,
    db: Session = Depends(get_db),
) -> SourceResponse:
    return SourceService(db).update_rules(source_id, payload)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_source(source_id: str, db: Session = Depends(get_db)) -> Response:
    SourceService(db).delete_source(source_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{source_id}/scan", response_model=ScanRunResponse)
def trigger_source_scan(source_id: str, db: Session = Depends(get_db)) -> ScanRunResponse:
    return ScanService(db).run_discovery_scan(source_id)