import csv
import io
from typing import Any

from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, ValidationError
from app.db.models import RecoveryManifestItem
from app.db.repositories import (
    AssetRepository,
    RecoveryManifestRepository,
    SourceRepository,
)
from app.schemas.recovery import (
    RecoveryManifestCreateRequest,
    RecoveryManifestItemResponse,
    RecoveryManifestUpdateRequest,
)


class RecoveryService:
    def __init__(self, db: Session) -> None:
        self.repo = RecoveryManifestRepository(db)
        self.source_repo = SourceRepository(db)
        self.asset_repo = AssetRepository(db)

    def create_item(
        self, payload: RecoveryManifestCreateRequest
    ) -> RecoveryManifestItemResponse:
        source = self.source_repo.get_by_id(payload.source_id)
        if not source:
            raise NotFoundError(f"Data source '{payload.source_id}' not found.")

        asset = self.asset_repo.get_by_id(payload.asset_id)
        if not asset:
            raise NotFoundError(f"Asset '{payload.asset_id}' not found.")

        if asset.source_id != source.id:
            raise ValidationError(
                "Asset does not belong to the specified data source.",
                code="SOURCE_ASSET_MISMATCH",
            )

        item = RecoveryManifestItem(
            source_id=source.id,
            asset_id=asset.id,
            action_type=payload.action_type,
            target_path=payload.target_path.strip(),
            status="planned",
            notes=payload.notes.strip() if payload.notes else None,
        )
        created = self.repo.create(item)
        return self._to_response(created)

    def list_items(
        self,
        *,
        source_id: str | None = None,
        status: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[RecoveryManifestItemResponse], int]:
        items, total = self.repo.list_items(
            source_id=source_id,
            status=status,
            page=page,
            page_size=page_size,
        )
        return [self._to_response(item) for item in items], total

    def get_item(self, item_id: str) -> RecoveryManifestItemResponse:
        item = self.repo.get_by_id(item_id)
        if not item:
            raise NotFoundError(f"Recovery manifest item '{item_id}' not found.")
        return self._to_response(item)

    def update_item(
        self, item_id: str, payload: RecoveryManifestUpdateRequest
    ) -> RecoveryManifestItemResponse:
        item = self.repo.get_by_id(item_id)
        if not item:
            raise NotFoundError(f"Recovery manifest item '{item_id}' not found.")
        updated = self.repo.update(
            item,
            status=payload.status,
            target_path=payload.target_path.strip() if payload.target_path else None,
            notes=payload.notes,
        )
        return self._to_response(updated)

    def delete_item(self, item_id: str) -> None:
        item = self.repo.get_by_id(item_id)
        if not item:
            raise NotFoundError(f"Recovery manifest item '{item_id}' not found.")
        self.repo.delete(item)

    def export_json(
        self,
        *,
        source_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        items = self.repo.list_for_export(source_id=source_id, status=status)
        return [self._to_response(item).model_dump(mode="json") for item in items]

    def export_csv(
        self,
        *,
        source_id: str | None = None,
        status: str | None = None,
    ) -> str:
        rows = self.export_json(source_id=source_id, status=status)
        fieldnames = [
            "id",
            "source_id",
            "asset_id",
            "asset_name",
            "canonical_path",
            "size_bytes",
            "content_sha256",
            "action_type",
            "target_path",
            "status",
            "notes",
            "created_at",
            "updated_at",
        ]
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({key: row.get(key, "") for key in fieldnames})
        return buffer.getvalue()

    @staticmethod
    def _to_response(item: RecoveryManifestItem) -> RecoveryManifestItemResponse:
        asset = item.asset
        return RecoveryManifestItemResponse(
            id=item.id,
            source_id=item.source_id,
            asset_id=item.asset_id,
            asset_name=asset.name if asset else "",
            canonical_path=asset.canonical_path if asset else "",
            size_bytes=asset.size_bytes if asset else 0,
            content_sha256=asset.content_sha256 if asset else None,
            action_type=item.action_type,
            target_path=item.target_path,
            status=item.status,
            notes=item.notes,
            created_at=item.created_at,
            updated_at=item.updated_at,
        )