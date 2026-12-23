import logging
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import NotFoundError, ValidationError
from app.db.base import utcnow
from app.db.models import ScanRun
from app.db.repositories import (
    AssetRepository,
    ScanErrorRepository,
    ScanRunRepository,
    SourceRepository,
)
from app.engine.contracts import DiscoveredAssetDTO, DiscoveryErrorDTO
from app.engine.registry import connector_registry
from app.schemas.scan import ScanErrorResponse, ScanRunResponse

logger = logging.getLogger(__name__)


class ScanService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.source_repo = SourceRepository(db)
        self.scan_repo = ScanRunRepository(db)
        self.asset_repo = AssetRepository(db)
        self.error_repo = ScanErrorRepository(db)

    def run_discovery_scan(self, source_id: str) -> ScanRunResponse:
        source = self.source_repo.get_by_id(source_id)
        if not source:
            raise NotFoundError(f"Data source '{source_id}' not found.")

        connector = connector_registry.get(source.source_type)
        if not connector:
            raise ValidationError(f"No connector registered for source type '{source.source_type}'.")

        scan_run = self.scan_repo.create(
            ScanRun(
                source_id=source.id,
                scan_type="discovery",
                status="running",
            )
        )

        scan_config = dict(source.config_json or {})
        scan_config["ignore_patterns"] = list(source.ignore_patterns_json or [])
        scan_config["max_depth"] = source.max_depth
        scan_config["max_file_size_bytes"] = source.max_file_size_bytes

        asset_batch: list[DiscoveredAssetDTO] = []
        error_batch: list[DiscoveryErrorDTO] = []
        seen_paths: set[str] = set()

        total_discovered = 0
        supported_count = 0
        unsupported_count = 0
        error_count = 0
        source_unavailable = False

        try:
            for item in connector.discover(scan_config):
                if isinstance(item, DiscoveredAssetDTO):
                    asset_batch.append(item)
                    seen_paths.add(item.canonical_path)
                    total_discovered += 1
                    if item.is_supported:
                        supported_count += 1
                    else:
                        unsupported_count += 1
                elif isinstance(item, DiscoveryErrorDTO):
                    error_batch.append(item)
                    error_count += 1
                    if item.error_code == "SOURCE_UNAVAILABLE":
                        source_unavailable = True

                if len(asset_batch) + len(error_batch) >= settings.scan_batch_size:
                    self._flush_batches(source.id, scan_run.id, asset_batch, error_batch)

            if asset_batch or error_batch:
                self._flush_batches(source.id, scan_run.id, asset_batch, error_batch)

            # Only reconcile missing assets if the root source itself was accessible
            if not source_unavailable:
                self.asset_repo.mark_missing_assets(source.id, seen_paths)

            finished_at = utcnow()
            scan_run.total_discovered = total_discovered
            scan_run.supported_count = supported_count
            scan_run.unsupported_count = unsupported_count
            scan_run.error_count = error_count
            scan_run.finished_at = finished_at

            if source_unavailable:
                scan_run.status = "failed"
                source.status = "error"
            elif error_count > 0:
                scan_run.status = "completed_with_errors"
                source.status = "active"
                source.last_scanned_at = finished_at
            else:
                scan_run.status = "completed"
                source.status = "active"
                source.last_scanned_at = finished_at

            self.db.commit()
            self.db.refresh(scan_run)
            logger.info(
                "Discovery scan %s for source '%s' finished: status=%s, discovered=%d, errors=%d",
                scan_run.id,
                source.name,
                scan_run.status,
                total_discovered,
                error_count,
            )
            return self._to_response(scan_run, source.name)

        except Exception as exc:
            logger.exception("Unexpected failure during scan %s", scan_run.id)
            self.db.rollback()
            scan_run = self.scan_repo.get_by_id(scan_run.id) or scan_run
            scan_run.status = "failed"
            scan_run.error_count = error_count + 1
            scan_run.finished_at = utcnow()
            self.error_repo.add_batch(
                scan_run.id,
                source.id,
                [
                    DiscoveryErrorDTO(
                        target_path=source.normalized_location,
                        error_code="UNEXPECTED_SCAN_ERROR",
                        error_message=str(exc),
                    )
                ],
            )
            self.db.commit()
            return self._to_response(scan_run, source.name)

    def _flush_batches(
        self,
        source_id: str,
        scan_run_id: str,
        asset_batch: list[DiscoveredAssetDTO],
        error_batch: list[DiscoveryErrorDTO],
    ) -> None:
        self.asset_repo.upsert_batch(source_id, scan_run_id, asset_batch)
        self.error_repo.add_batch(scan_run_id, source_id, error_batch)
        self.db.commit()
        asset_batch.clear()
        error_batch.clear()

    def list_scans(
        self, source_id: str | None = None, limit: int = 25, offset: int = 0
    ) -> list[ScanRunResponse]:
        runs = self.scan_repo.list_runs(source_id=source_id, limit=limit, offset=offset)
        return [self._to_response(run, run.source.name if run.source else "") for run in runs]

    def get_scan(self, scan_id: str) -> ScanRunResponse:
        run = self.scan_repo.get_by_id(scan_id)
        if not run:
            raise NotFoundError(f"Scan run '{scan_id}' not found.")
        return self._to_response(run, run.source.name if run.source else "")

    def get_scan_errors(
        self, scan_id: str, limit: int = 50, offset: int = 0
    ) -> tuple[list[ScanErrorResponse], int]:
        run = self.scan_repo.get_by_id(scan_id)
        if not run:
            raise NotFoundError(f"Scan run '{scan_id}' not found.")
        errors, total = self.error_repo.list_by_scan(scan_id, limit=limit, offset=offset)
        return [ScanErrorResponse.model_validate(err) for err in errors], total

    def list_recent_errors(
        self, source_id: str | None = None, limit: int = 50, offset: int = 0
    ) -> tuple[list[ScanErrorResponse], int]:
        errors, total = self.error_repo.list_recent(source_id=source_id, limit=limit, offset=offset)
        return [ScanErrorResponse.model_validate(err) for err in errors], total

    @staticmethod
    def _to_response(run: ScanRun, source_name: str) -> ScanRunResponse:
        return ScanRunResponse(
            id=run.id,
            source_id=run.source_id,
            source_name=source_name,
            scan_type=run.scan_type,
            status=run.status,
            total_discovered=run.total_discovered,
            supported_count=run.supported_count,
            unsupported_count=run.unsupported_count,
            error_count=run.error_count,
            started_at=run.started_at,
            finished_at=run.finished_at,
        )