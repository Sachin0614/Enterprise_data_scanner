from typing import Any

from sqlalchemy import Select, delete, desc, func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.db.base import utcnow
from app.db.models import Asset, DataSource, RecoveryManifestItem, ScanError, ScanRun
from app.engine.contracts import DiscoveredAssetDTO, DiscoveryErrorDTO


SQLITE_IN_CHUNK_SIZE = 500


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

    def update_rules(
        self,
        source: DataSource,
        *,
        ignore_patterns: list[str],
        max_depth: int | None,
        max_file_size_bytes: int | None,
    ) -> DataSource:
        source.ignore_patterns_json = ignore_patterns
        source.max_depth = max_depth
        source.max_file_size_bytes = max_file_size_bytes
        source.updated_at = utcnow()
        self.db.commit()
        self.db.refresh(source)
        return source

    def delete(self, source: DataSource) -> None:
        source_id = source.id
        self.db.execute(
            delete(RecoveryManifestItem).where(RecoveryManifestItem.source_id == source_id)
        )
        self.db.execute(delete(ScanError).where(ScanError.source_id == source_id))
        self.db.execute(delete(Asset).where(Asset.source_id == source_id))
        self.db.execute(delete(ScanRun).where(ScanRun.source_id == source_id))
        self.db.execute(delete(DataSource).where(DataSource.id == source_id))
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
        existing_by_path: dict[str, Asset] = {}
        for i in range(0, len(paths), SQLITE_IN_CHUNK_SIZE):
            chunk = paths[i : i + SQLITE_IN_CHUNK_SIZE]
            existing_stmt = select(Asset).where(
                Asset.source_id == source_id,
                Asset.canonical_path.in_(chunk),
            )
            for asset in self.db.scalars(existing_stmt).all():
                existing_by_path[asset.canonical_path] = asset

        now = utcnow()
        for item in items:
            content_sha256 = getattr(item, "content_sha256", None)
            triage_status = getattr(item, "triage_status", "healthy")
            triage_reason = getattr(item, "triage_reason", None)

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
                existing.content_sha256 = content_sha256
                if existing.triage_status != "quarantined":
                    existing.triage_status = triage_status
                    existing.triage_reason = triage_reason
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
                    content_sha256=content_sha256,
                    triage_status=triage_status,
                    triage_reason=triage_reason,
                    discovery_status=item.discovery_status,
                    metadata_json=item.metadata_json,
                    discovered_at=now,
                    updated_at=now,
                )
                self.db.add(new_asset)
                existing_by_path[item.canonical_path] = new_asset

    def mark_missing_assets(self, source_id: str, seen_paths: set[str]) -> int:
        stmt = select(Asset.id, Asset.canonical_path).where(
            Asset.source_id == source_id,
            Asset.discovery_status != "missing",
        )
        missing_ids = [
            asset_id
            for asset_id, canonical_path in self.db.execute(stmt).all()
            if canonical_path not in seen_paths
        ]
        if not missing_ids:
            return 0

        now = utcnow()
        for i in range(0, len(missing_ids), SQLITE_IN_CHUNK_SIZE):
            chunk = missing_ids[i : i + SQLITE_IN_CHUNK_SIZE]
            self.db.execute(
                update(Asset)
                .where(Asset.id.in_(chunk))
                .values(discovery_status="missing", updated_at=now)
            )
        return len(missing_ids)

    def update_triage(
        self,
        asset: Asset,
        *,
        triage_status: str,
        triage_reason: str | None = None,
    ) -> Asset:
        asset.triage_status = triage_status
        asset.triage_reason = triage_reason
        asset.updated_at = utcnow()
        self.db.commit()
        self.db.refresh(asset)
        return asset

    def query_assets(
        self,
        *,
        search: str | None = None,
        source_id: str | None = None,
        category: str | None = None,
        is_supported: bool | None = None,
        discovery_status: str | None = None,
        triage_status: str | None = None,
        content_sha256: str | None = None,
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
        if triage_status:
            filters.append(Asset.triage_status == triage_status)
        if content_sha256:
            filters.append(Asset.content_sha256 == content_sha256)

        if filters:
            stmt = stmt.where(*filters)
            count_stmt = count_stmt.where(*filters)

        total = int(self.db.scalar(count_stmt) or 0)
        offset = (page - 1) * page_size
        stmt = stmt.order_by(desc(Asset.updated_at), Asset.name).offset(offset).limit(page_size)
        items = list(self.db.scalars(stmt).all())
        return items, total

    def list_duplicate_groups(
        self,
        *,
        source_id: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[dict[str, Any]], int]:
        base_filters = [
            Asset.discovery_status != "missing",
            Asset.content_sha256.is_not(None),
            Asset.content_sha256 != "",
            Asset.size_bytes > 0,
        ]
        if source_id:
            base_filters.append(Asset.source_id == source_id)

        grouped_subquery = (
            select(
                Asset.content_sha256.label("content_sha256"),
                func.count(Asset.id).label("file_count"),
                func.sum(Asset.size_bytes).label("total_size_bytes"),
                func.min(Asset.size_bytes).label("unit_size_bytes"),
                func.min(Asset.name).label("sample_name"),
            )
            .where(*base_filters)
            .group_by(Asset.content_sha256)
            .having(func.count(Asset.id) > 1)
            .subquery()
        )

        total = int(self.db.scalar(select(func.count()).select_from(grouped_subquery)) or 0)
        if total == 0:
            return [], 0

        offset = (page - 1) * page_size
        page_rows = self.db.execute(
            select(grouped_subquery)
            .order_by(
                desc(grouped_subquery.c.total_size_bytes - grouped_subquery.c.unit_size_bytes),
                desc(grouped_subquery.c.file_count),
            )
            .offset(offset)
            .limit(page_size)
        ).all()

        hashes = [row.content_sha256 for row in page_rows]
        assets_stmt = (
            select(Asset)
            .options(joinedload(Asset.source))
            .where(*base_filters, Asset.content_sha256.in_(hashes))
            .order_by(Asset.canonical_path)
        )
        assets_by_hash: dict[str, list[Asset]] = {h: [] for h in hashes}
        for asset in self.db.scalars(assets_stmt).all():
            if asset.content_sha256 in assets_by_hash:
                assets_by_hash[asset.content_sha256].append(asset)

        groups: list[dict[str, Any]] = []
        for row in page_rows:
            total_size = int(row.total_size_bytes or 0)
            unit_size = int(row.unit_size_bytes or 0)
            groups.append(
                {
                    "content_sha256": row.content_sha256,
                    "file_count": int(row.file_count),
                    "total_size_bytes": total_size,
                    "wasted_bytes": max(0, total_size - unit_size),
                    "sample_name": row.sample_name or "",
                    "assets": assets_by_hash.get(row.content_sha256, []),
                }
            )
        return groups, total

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
        flagged = int(
            self.db.scalar(
                select(func.count(Asset.id)).where(
                    *base_filter,
                    Asset.discovery_status != "missing",
                    Asset.triage_status != "healthy",
                )
            )
            or 0
        )
        dup_subquery = (
            select(Asset.content_sha256)
            .where(
                *base_filter,
                Asset.discovery_status != "missing",
                Asset.content_sha256.is_not(None),
                Asset.content_sha256 != "",
                Asset.size_bytes > 0,
            )
            .group_by(Asset.content_sha256)
            .having(func.count(Asset.id) > 1)
            .subquery()
        )
        duplicate_groups = int(self.db.scalar(select(func.count()).select_from(dup_subquery)) or 0)

        error_filter = [ScanError.source_id == source_id] if source_id else []
        errors = int(self.db.scalar(select(func.count(ScanError.id)).where(*error_filter)) or 0)
        return {
            "total_assets": total,
            "supported_assets": supported,
            "unsupported_assets": unsupported,
            "missing_assets": missing,
            "total_errors": errors,
            "flagged_assets": flagged,
            "duplicate_groups": duplicate_groups,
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


class RecoveryManifestRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, item_id: str) -> RecoveryManifestItem | None:
        stmt = (
            select(RecoveryManifestItem)
            .options(joinedload(RecoveryManifestItem.asset))
            .where(RecoveryManifestItem.id == item_id)
        )
        return self.db.scalar(stmt)

    def list_items(
        self,
        *,
        source_id: str | None = None,
        status: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[RecoveryManifestItem], int]:
        filters = []
        if source_id:
            filters.append(RecoveryManifestItem.source_id == source_id)
        if status:
            filters.append(RecoveryManifestItem.status == status)

        total = int(
            self.db.scalar(select(func.count(RecoveryManifestItem.id)).where(*filters)) or 0
        )
        offset = (page - 1) * page_size
        stmt = (
            select(RecoveryManifestItem)
            .options(joinedload(RecoveryManifestItem.asset))
            .where(*filters)
            .order_by(desc(RecoveryManifestItem.created_at))
            .offset(offset)
            .limit(page_size)
        )
        return list(self.db.scalars(stmt).all()), total

    def list_for_export(
        self,
        *,
        source_id: str | None = None,
        status: str | None = None,
    ) -> list[RecoveryManifestItem]:
        filters = []
        if source_id:
            filters.append(RecoveryManifestItem.source_id == source_id)
        if status:
            filters.append(RecoveryManifestItem.status == status)

        stmt = (
            select(RecoveryManifestItem)
            .options(joinedload(RecoveryManifestItem.asset))
            .where(*filters)
            .order_by(desc(RecoveryManifestItem.created_at))
        )
        return list(self.db.scalars(stmt).all())

    def create(self, item: RecoveryManifestItem) -> RecoveryManifestItem:
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return self.get_by_id(item.id) or item

    def update(
        self,
        item: RecoveryManifestItem,
        *,
        status: str,
        target_path: str | None = None,
        notes: str | None = None,
    ) -> RecoveryManifestItem:
        item.status = status
        if target_path is not None:
            item.target_path = target_path
        if notes is not None:
            item.notes = notes
        item.updated_at = utcnow()
        self.db.commit()
        self.db.refresh(item)
        return self.get_by_id(item.id) or item

    def delete(self, item: RecoveryManifestItem) -> None:
        self.db.execute(
            delete(RecoveryManifestItem).where(RecoveryManifestItem.id == item.id)
        )
        self.db.commit()