from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.db.models import Asset
from app.db.repositories import AssetRepository
from app.schemas.asset import (
    AssetDetailResponse,
    AssetInventorySummary,
    AssetSummaryResponse,
)


class AssetService:
    def __init__(self, db: Session) -> None:
        self.repo = AssetRepository(db)

    def list_assets(
        self,
        *,
        search: str | None = None,
        source_id: str | None = None,
        category: str | None = None,
        is_supported: bool | None = None,
        discovery_status: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[AssetSummaryResponse], int]:
        assets, total = self.repo.query_assets(
            search=search,
            source_id=source_id,
            category=category,
            is_supported=is_supported,
            discovery_status=discovery_status,
            page=page,
            page_size=page_size,
        )
        return [self._to_summary(asset) for asset in assets], total

    def get_asset_detail(self, asset_id: str) -> AssetDetailResponse:
        asset = self.repo.get_by_id(asset_id)
        if not asset:
            raise NotFoundError(f"Asset '{asset_id}' not found.")
        return AssetDetailResponse(
            id=asset.id,
            source_id=asset.source_id,
            source_name=asset.source.name if asset.source else "",
            source_type=asset.source.source_type if asset.source else "local_folder",
            last_scan_run_id=asset.last_scan_run_id,
            asset_type=asset.asset_type,
            name=asset.name,
            canonical_path=asset.canonical_path,
            relative_path=asset.relative_path,
            extension=asset.extension,
            mime_type=asset.mime_type,
            category=asset.category,
            is_supported=asset.is_supported,
            size_bytes=asset.size_bytes,
            discovery_status=asset.discovery_status,
            source_created_at=asset.source_created_at,
            source_modified_at=asset.source_modified_at,
            fingerprint=asset.fingerprint,
            metadata_json=asset.metadata_json,
            discovered_at=asset.discovered_at,
            updated_at=asset.updated_at,
        )

    def get_summary(self, source_id: str | None = None) -> AssetInventorySummary:
        counts = self.repo.get_summary_counts(source_id=source_id)
        return AssetInventorySummary(**counts)

    @staticmethod
    def _to_summary(asset: Asset) -> AssetSummaryResponse:
        return AssetSummaryResponse(
            id=asset.id,
            source_id=asset.source_id,
            source_name=asset.source.name if asset.source else "",
            source_type=asset.source.source_type if asset.source else "local_folder",
            asset_type=asset.asset_type,
            name=asset.name,
            canonical_path=asset.canonical_path,
            relative_path=asset.relative_path,
            extension=asset.extension,
            mime_type=asset.mime_type,
            category=asset.category,
            is_supported=asset.is_supported,
            size_bytes=asset.size_bytes,
            discovery_status=asset.discovery_status,
            source_modified_at=asset.source_modified_at,
            discovered_at=asset.discovered_at,
            updated_at=asset.updated_at,
        )