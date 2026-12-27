from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import Asset, RecoveryAuditLog, RecoveryManifestItem


class RecoveryAuditRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_manifest_items_for_execution(
        self,
        *,
        source_id: str | None = None,
        item_ids: list[str] | None = None,
        only_approved: bool = False,
    ) -> list[tuple[RecoveryManifestItem, Asset]]:
        stmt = (
            select(RecoveryManifestItem, Asset)
            .join(Asset, Asset.id == RecoveryManifestItem.asset_id)
        )
        if source_id:
            stmt = stmt.where(RecoveryManifestItem.source_id == source_id)
        if item_ids:
            stmt = stmt.where(RecoveryManifestItem.id.in_(item_ids))
        if only_approved:
            stmt = stmt.where(RecoveryManifestItem.status == "approved")
        else:
            stmt = stmt.where(RecoveryManifestItem.status.in_(["planned", "approved"]))

        stmt = stmt.order_by(RecoveryManifestItem.created_at.asc())
        return list(self.db.execute(stmt).all())

    def create_log(
        self,
        *,
        manifest_item_id: str | None,
        source_id: str,
        asset_id: str | None,
        action_type: str,
        dry_run: bool,
        source_path: str,
        target_path: str,
        expected_sha256: str | None,
        actual_sha256: str | None,
        hash_verified: bool | None,
        bytes_transferred: int,
        status: str,
        message: str | None = None,
    ) -> RecoveryAuditLog:
        log = RecoveryAuditLog(
            manifest_item_id=manifest_item_id,
            source_id=source_id,
            asset_id=asset_id,
            action_type=action_type,
            dry_run=dry_run,
            source_path=source_path,
            target_path=target_path,
            expected_sha256=expected_sha256,
            actual_sha256=actual_sha256,
            hash_verified=hash_verified,
            bytes_transferred=bytes_transferred,
            status=status,
            message=message,
            executed_at=utcnow(),
        )
        self.db.add(log)
        self.db.flush()
        return log

    def list_logs(
        self,
        *,
        source_id: str | None = None,
        manifest_item_id: str | None = None,
        dry_run: bool | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[RecoveryAuditLog], int]:
        base = select(RecoveryAuditLog)
        count_stmt = select(func.count(RecoveryAuditLog.id))

        if source_id:
            base = base.where(RecoveryAuditLog.source_id == source_id)
            count_stmt = count_stmt.where(RecoveryAuditLog.source_id == source_id)
        if manifest_item_id:
            base = base.where(RecoveryAuditLog.manifest_item_id == manifest_item_id)
            count_stmt = count_stmt.where(RecoveryAuditLog.manifest_item_id == manifest_item_id)
        if dry_run is not None:
            base = base.where(RecoveryAuditLog.dry_run.is_(dry_run))
            count_stmt = count_stmt.where(RecoveryAuditLog.dry_run.is_(dry_run))

        total = int(self.db.execute(count_stmt).scalar_one() or 0)
        stmt = (
            base.order_by(RecoveryAuditLog.executed_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list(self.db.execute(stmt).scalars().all())
        return items, total