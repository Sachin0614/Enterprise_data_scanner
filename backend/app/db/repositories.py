from sqlalchemy import Select, desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.db.base import utcnow
from app.db.models import Asset, DataSource, ScanError, ScanRun
from app.engine.contracts import DiscoveredAssetDTO, DiscoveryErrorDTO


class SourceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, source_id: str) -> DataSource | None:
        return self.db.get(DataSource, source_id)

    def get_by_location(self, source_type: str, normalized_location: str) -> DataSource | None:
        stmt = select(DataSource).where(
            DataSource.source_type == source_type,
            DataSource.normalized_location == normalized_location,
        )
        return self.db.scalar(stmt)

    def list_all(self, source_type: str | None = None) -> list[DataSource]:
        stmt = select(DataSource).order_by(desc(DataSource.created_at))
        if source_type:
            stmt = stmt.where(DataSource.source_type == source_type)
        return list(self.db.scalars(stmt).all())

    def create(self, source: DataSource) -> DataSource:
        self.db.add(source)
        self.db.commit()
        self.db.refresh(source)
        return source

    def delete(self, source: DataSource) -> None:
        self.db.delete(source)
        self.db.commit()

    def get_asset_counts_by_source(self) -> dict[str, int]:
        stmt = (
            select(Asset.source_id, func.count(Asset.id))
            .where(Asset.discovery_status != "missing")
            .group_by(Asset.source_id)
        )
        return {source_id: count for source_id, count in self.db.execute(stmt).all()}


class ScanRunRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, scan_id: str) -> ScanRun | None:
        stmt = select(ScanRun).options(joinedload(ScanRun.source)).where(ScanRun.id == scan_id)
        return self.db.scalar(stmt)

    def list_runs(self, source_id: str | None = None, limit: int = 25, offset: int = 0) -> list[ScanRun]:
        stmt = (
            select(ScanRun)
            .options(joinedload(ScanRun.source))
            .order_by(desc(ScanRun.started_at))
            .limit(limit)
            .offset(offset)
        )
        if source_id:
            stmt = stmt.where(ScanRun.source_id == source_id)
        return list(self.db.scalars(stmt).all())

    def create(self, scan_run: ScanRun) -> ScanRun:
        self.db.add(scan_run)
        self.db.commit()
        self.db.refresh(scan_run)
        return scan_run


class AssetRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, asset_id: str) -> Asset | None:
        stmt = select(Asset).options(joinedload(Asset.source)).where(Asset.id == asset_id)
        return self.db.scalar(stmt)

    def upsert_batch(
        self,
        source_id: str,
        scan_run_id: str,
        items: list[DiscoveredAssetDTO],
    ) -> None:
        if not items:
            return

        paths = [item.canonical_path for item in items]
        existing_stmt = select(Asset).where(
            Asset.source_id == source_id,
            Asset.canonical_path.in_(paths),
        )
        existing_by_path = {
            asset.canonical_path: asset for asset in self.db.scalars(existing_stmt).all()
        }

        now = utcnow()
        for item in items:
            existing = existing_by_path.get(item.canonical_path)
            if existing:
                existing.last_scan_run_id = scan_run_id
                existing.name = item.name
                existing.relative_path = item.relative_path
                existing.extension = item.extension
                existing.mime_type = item.mime_type
                existing.category = item.category.value
                existing.is_supported = item.is_supported
                existing.size_bytes = item.size_bytes
                existing.source_created_at = item.source_created_at
                existing.source_modified_at = item.source_modified_at
                existing.fingerprint = item.fingerprint
                existing.discovery_status = item.discovery_status
                existing.metadata_json = item.metadata_json
                existing.updated_at = now
            else:
                new_asset = Asset(
                    source_id=source_id,
                    last_scan_run_id=scan_run_id,
                    asset_type=item.asset_type,
                    name=item.name,
                    canonical_path=item.canonical_path,
                    relative_path=item.relative_path,
                    extension=item.extension,
                    mime_type=item.mime_type,
                    category=item.category.value,
                    is_supported=item.is_supported,
                    size_bytes=item.size_bytes,
                    source_created_at=item.source_created_at,
                    source_modified_at=item.source_modified_at,
                    fingerprint=item.fingerprint,
                    discovery_status=item.discovery_status,
                    metadata_json=item.metadata_json,
                    discovered_at=now,
                    updated_at=now,
                )
                self.db.add(new_asset)
                existing_by_path[item.canonical_path] = new_asset

    def mark_missing_assets(self, source_id: str, seen_paths: set[str]) -> int:
        stmt = select(Asset).where(
            Asset.source_id == source_id,
            Asset.discovery_status != "missing",
        )
        missing_count = 0
        now = utcnow()
        for asset in self.db.scalars(stmt).all():
            if asset.canonical_path not in seen_paths:
                asset.discovery_status = "missing"
                asset.updated_at = now
                missing_count += 1
        return missing_count

    def query_assets(
        self,
        *,
        search: str | None = None,
        source_id: str | None = None,
        category: str | None = None,
        is_supported: bool | None = None,
        discovery_status: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Asset], int]:
        stmt: Select[tuple[Asset]] = select(Asset).options(joinedload(Asset.source))
        count_stmt = select(func.count(Asset.id))

        filters = []
        if search:
            pattern = f"%{search.strip()}%"
            filters.append(
                or_(
                    Asset.name.ilike(pattern),
                    Asset.relative_path.ilike(pattern),
                    Asset.extension.ilike(pattern),
                )
            )
        if source_id:
            filters.append(Asset.source_id == source_id)
        if category:
            filters.append(Asset.category == category)
        if is_supported is not None:
            filters.append(Asset.is_supported == is_supported)
        if discovery_status:
            filters.append(Asset.discovery_status == discovery_status)

        if filters:
            stmt = stmt.where(*filters)
            count_stmt = count_stmt.where(*filters)

        total = int(self.db.scalar(count_stmt) or 0)
        offset = (page - 1) * page_size
        stmt = stmt.order_by(desc(Asset.updated_at), Asset.name).offset(offset).limit(page_size)
        items = list(self.db.scalars(stmt).all())
        return items, total

    def get_summary_counts(self, source_id: str | None = None) -> dict[str, int]:
        base_filter = [Asset.source_id == source_id] if source_id else []

        total = int(self.db.scalar(select(func.count(Asset.id)).where(*base_filter)) or 0)
        supported = int(
            self.db.scalar(
                select(func.count(Asset.id)).where(*base_filter, Asset.is_supported.is_(True))
            )
            or 0
        )
        unsupported = int(
            self.db.scalar(
                select(func.count(Asset.id)).where(*base_filter, Asset.is_supported.is_(False))
            )
            or 0
        )
        missing = int(
            self.db.scalar(
                select(func.count(Asset.id)).where(*base_filter, Asset.discovery_status == "missing")
            )
            or 0
        )
        error_filter = [ScanError.source_id == source_id] if source_id else []
        errors = int(self.db.scalar(select(func.count(ScanError.id)).where(*error_filter)) or 0)
        return {
            "total_assets": total,
            "supported_assets": supported,
            "unsupported_assets": unsupported,
            "missing_assets": missing,
            "total_errors": errors,
        }


class ScanErrorRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def add_batch(
        self,
        scan_run_id: str,
        source_id: str,
        errors: list[DiscoveryErrorDTO],
    ) -> None:
        for err in errors:
            self.db.add(
                ScanError(
                    scan_run_id=scan_run_id,
                    source_id=source_id,
                    target_path=err.target_path,
                    error_stage=err.error_stage,
                    error_code=err.error_code,
                    error_message=err.error_message,
                )
            )

    def list_by_scan(self, scan_run_id: str, limit: int = 50, offset: int = 0) -> tuple[list[ScanError], int]:
        total = int(
            self.db.scalar(
                select(func.count(ScanError.id)).where(ScanError.scan_run_id == scan_run_id)
            )
            or 0
        )
        stmt = (
            select(ScanError)
            .where(ScanError.scan_run_id == scan_run_id)
            .order_by(desc(ScanError.occurred_at))
            .offset(offset)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all()), total

    def list_recent(
        self, source_id: str | None = None, limit: int = 50, offset: int = 0
    ) -> tuple[list[ScanError], int]:
        filters = [ScanError.source_id == source_id] if source_id else []
        total = int(self.db.scalar(select(func.count(ScanError.id)).where(*filters)) or 0)
        stmt = (
            select(ScanError)
            .where(*filters)
            .order_by(desc(ScanError.occurred_at))
            .offset(offset)
            .limit(limit)
        )
        return list(self.db.scalars(stmt).all()), total