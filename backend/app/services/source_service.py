from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.db.models import DataSource
from app.db.repositories import SourceRepository
from app.engine.contracts import ConnectionValidationResult
from app.engine.registry import connector_registry
from app.schemas.source import SourceCreateRequest, SourceResponse


class SourceService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = SourceRepository(db)

    def validate_source(self, source_type: str, root_path: str) -> ConnectionValidationResult:
        connector = connector_registry.get(source_type)
        if not connector:
            raise ValidationError(f"Unsupported source type: {source_type}")
        return connector.validate_connection({"root_path": root_path})

    def create_source(self, payload: SourceCreateRequest) -> SourceResponse:
        validation = self.validate_source(payload.source_type, payload.root_path)
        if not validation.is_valid:
            raise ValidationError(validation.message, code="INVALID_SOURCE_PATH")

        existing = self.repo.get_by_location(payload.source_type, validation.normalized_location)
        if existing:
            raise ConflictError(
                f"This folder is already registered as '{existing.name}'.",
                code="DUPLICATE_SOURCE",
            )

        source = DataSource(
            name=payload.name.strip(),
            source_type=payload.source_type,
            normalized_location=validation.normalized_location,
            config_json={"root_path": validation.normalized_location},
            status="active",
        )
        created = self.repo.create(source)
        return self._to_response(created, asset_count=0)

    def list_sources(self, source_type: str | None = None) -> list[SourceResponse]:
        sources = self.repo.list_all(source_type=source_type)
        counts = self.repo.get_asset_counts_by_source()
        return [self._to_response(src, counts.get(src.id, 0)) for src in sources]

    def get_source(self, source_id: str) -> SourceResponse:
        source = self.repo.get_by_id(source_id)
        if not source:
            raise NotFoundError(f"Data source '{source_id}' not found.")
        counts = self.repo.get_asset_counts_by_source()
        return self._to_response(source, counts.get(source.id, 0))

    def delete_source(self, source_id: str) -> None:
        source = self.repo.get_by_id(source_id)
        if not source:
            raise NotFoundError(f"Data source '{source_id}' not found.")
        self.repo.delete(source)

    @staticmethod
    def _to_response(source: DataSource, asset_count: int) -> SourceResponse:
        return SourceResponse(
            id=source.id,
            name=source.name,
            source_type=source.source_type,
            normalized_location=source.normalized_location,
            config_json=source.config_json,
            status=source.status,
            asset_count=asset_count,
            last_scanned_at=source.last_scanned_at,
            created_at=source.created_at,
            updated_at=source.updated_at,
        )