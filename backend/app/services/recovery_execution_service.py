from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.engine.recovery_executor import execute_recovery_action
from app.repositories.recovery_audit_repo import RecoveryAuditRepository
from app.schemas.recovery_execution import (
    RecoveryAuditLogResponse,
    RecoveryExecuteRequest,
    RecoveryExecuteResponse,
    RecoveryExecutionItemResult,
)


class RecoveryExecutionService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = RecoveryAuditRepository(db)

    def execute(self, payload: RecoveryExecuteRequest) -> RecoveryExecuteResponse:
        pairs = self.repo.list_manifest_items_for_execution(
            source_id=payload.source_id,
            item_ids=payload.item_ids,
            only_approved=payload.only_approved,
        )

        results: list[RecoveryExecutionItemResult] = []
        succeeded_count = 0
        failed_count = 0
        skipped_count = 0

        for manifest_item, asset in pairs:
            outcome = execute_recovery_action(
                action_type=manifest_item.action_type,
                source_path_str=asset.canonical_path,
                target_path_str=manifest_item.target_path,
                expected_sha256=asset.content_sha256,
                dry_run=payload.dry_run,
                overwrite=payload.overwrite,
            )

            log = self.repo.create_log(
                manifest_item_id=manifest_item.id,
                source_id=manifest_item.source_id,
                asset_id=asset.id,
                action_type=manifest_item.action_type,
                dry_run=payload.dry_run,
                source_path=outcome.source_path,
                target_path=outcome.target_path,
                expected_sha256=outcome.expected_sha256,
                actual_sha256=outcome.actual_sha256,
                hash_verified=outcome.hash_verified,
                bytes_transferred=outcome.bytes_transferred,
                status=outcome.status,
                message=outcome.message,
            )

            if not payload.dry_run:
                if outcome.status == "completed":
                    manifest_item.status = "completed"
                    manifest_item.updated_at = utcnow()
                    if manifest_item.action_type == "quarantine":
                        asset.triage_status = "quarantined"
                        asset.triage_reason = (
                            manifest_item.notes
                            or "Quarantined via Recovery Execution Engine"
                        )
                        asset.updated_at = utcnow()
                elif outcome.status == "skipped":
                    manifest_item.status = "skipped"
                    manifest_item.updated_at = utcnow()
                else:
                    manifest_item.status = "failed"
                    manifest_item.updated_at = utcnow()

            if outcome.status in {"completed", "dry_run_ok"}:
                succeeded_count += 1
            elif outcome.status == "skipped":
                skipped_count += 1
            else:
                failed_count += 1

            results.append(
                RecoveryExecutionItemResult(
                    manifest_item_id=manifest_item.id,
                    asset_id=asset.id,
                    asset_name=asset.name,
                    action_type=manifest_item.action_type,
                    source_path=outcome.source_path,
                    target_path=outcome.target_path,
                    dry_run=payload.dry_run,
                    status=outcome.status,
                    bytes_transferred=outcome.bytes_transferred,
                    expected_sha256=outcome.expected_sha256,
                    actual_sha256=outcome.actual_sha256,
                    hash_verified=outcome.hash_verified,
                    message=outcome.message,
                    audit_log_id=log.id,
                )
            )

        self.db.commit()
        return RecoveryExecuteResponse(
            dry_run=payload.dry_run,
            total_selected=len(pairs),
            succeeded_count=succeeded_count,
            failed_count=failed_count,
            skipped_count=skipped_count,
            results=results,
        )

    def list_audit_logs(
        self,
        *,
        source_id: str | None = None,
        manifest_item_id: str | None = None,
        dry_run: bool | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[RecoveryAuditLogResponse], int]:
        logs, total = self.repo.list_logs(
            source_id=source_id,
            manifest_item_id=manifest_item_id,
            dry_run=dry_run,
            page=page,
            page_size=page_size,
        )
        return [RecoveryAuditLogResponse.model_validate(item) for item in logs], total