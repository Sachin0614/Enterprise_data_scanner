import importlib
import threading
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, sessionmaker

from app.repositories.jobs_repo import BackgroundJobsRepository
from app.schemas.compliance import PiiScanRequest
from app.schemas.jobs import (
    BackgroundJobCreateRequest,
    BackgroundJobPageResponse,
    BackgroundJobResponse,
)
from app.schemas.recovery_execution import RecoveryExecuteRequest
from app.services.compliance_service import ComplianceService
from app.services.extraction_service import ExtractionService
from app.services.phase6_service import Phase6Service
from app.services.recovery_execution_service import RecoveryExecutionService


def _run_discovery_scan(db: Session, source_id: str) -> dict[str, Any]:
    mod = importlib.import_module("app.services.scan_service")
    service_cls = getattr(mod, "ScanService")
    svc = service_cls(db)
    for method_name in ("trigger_scan", "run_scan", "scan_source"):
        fn = getattr(svc, method_name, None)
        if callable(fn):
            res = fn(source_id)
            if hasattr(res, "model_dump"):
                return res.model_dump(mode="json")
            if isinstance(res, dict):
                return res
            return {"status": "completed", "scan_run_id": getattr(res, "id", None)}
    raise RuntimeError("No compatible scan method found on ScanService.")


def _execute_job_worker(
    job_id: str,
    session_factory: sessionmaker,
) -> None:
    db: Session = session_factory()
    try:
        repo = BackgroundJobsRepository(db)
        job = repo.get_job(job_id)
        if job is None:
            return

        repo.mark_running(job, progress_pct=15)
        db.commit()

        params = job.payload_json or {}
        result_data: dict[str, Any]
        webhook_event: tuple[str, dict[str, Any]] | None = None

        if job.job_type == "extract":
            if not job.source_id:
                raise ValueError("source_id is required for 'extract' job.")
            res = ExtractionService(db).extract_source(
                job.source_id,
                force_reextract=bool(params.get("force_reextract", False)),
                max_files=params.get("max_files"),
            )
            result_data = res.model_dump(mode="json")

        elif job.job_type == "pii_scan":
            if not job.source_id:
                raise ValueError("source_id is required for 'pii_scan' job.")
            req = PiiScanRequest(
                auto_extract_missing=bool(params.get("auto_extract_missing", True)),
                auto_flag_high_risk=bool(params.get("auto_flag_high_risk", True)),
                max_files=params.get("max_files"),
            )
            res = ComplianceService(db).scan_source(job.source_id, req)
            result_data = res.model_dump(mode="json")
            if (res.critical_count + res.high_count) > 0:
                webhook_event = (
                    "pii_high_risk",
                    {
                        "source_id": job.source_id,
                        "job_id": job.id,
                        "critical_count": res.critical_count,
                        "high_count": res.high_count,
                        "findings_created": res.findings_created,
                        "assets_flagged": res.assets_flagged,
                    },
                )

        elif job.job_type == "recovery_execute":
            req = RecoveryExecuteRequest(
                source_id=job.source_id or params.get("source_id"),
                item_ids=params.get("item_ids"),
                dry_run=bool(params.get("dry_run", True)),
                overwrite=bool(params.get("overwrite", False)),
                only_approved=bool(params.get("only_approved", False)),
            )
            res = RecoveryExecutionService(db).execute(req)
            result_data = res.model_dump(mode="json")
            webhook_event = (
                "recovery_completed",
                {
                    "source_id": job.source_id,
                    "job_id": job.id,
                    "dry_run": req.dry_run,
                    "succeeded_count": result_data.get("succeeded_count", 0),
                    "failed_count": result_data.get("failed_count", 0),
                },
            )

        elif job.job_type == "scan":
            if not job.source_id:
                raise ValueError("source_id is required for 'scan' job.")
            result_data = _run_discovery_scan(db, job.source_id)
            webhook_event = (
                "scan_completed",
                {
                    "source_id": job.source_id,
                    "job_id": job.id,
                    "trigger": "background_job",
                },
            )

        else:
            raise ValueError(f"Unsupported job_type '{job.job_type}'.")

        job = repo.get_job(job_id)
        if job is not None:
            repo.mark_completed(job, result_data)
            db.commit()

        if webhook_event is not None:
            Phase6Service(db).dispatch_event_async(
                webhook_event[0], webhook_event[1]
            )
    except Exception as exc:
        db.rollback()
        repo = BackgroundJobsRepository(db)
        job = repo.get_job(job_id)
        if job is not None:
            repo.mark_failed(job, str(exc))
            db.commit()
    finally:
        db.close()


class BackgroundJobService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = BackgroundJobsRepository(db)

    def enqueue_job(
        self,
        payload: BackgroundJobCreateRequest,
        *,
        created_by: str | None = None,
        run_inline: bool = False,
    ) -> BackgroundJobResponse:
        if payload.job_type in {"scan", "extract", "pii_scan"} and not payload.source_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"source_id is required for job_type '{payload.job_type}'.",
            )

        job = self.repo.create_job(
            job_type=payload.job_type,
            source_id=payload.source_id,
            payload_json=payload.params,
            created_by=created_by,
        )
        self.db.commit()
        self.db.refresh(job)

        session_factory = sessionmaker(
            bind=self.db.get_bind(),
            autocommit=False,
            autoflush=False,
        )

        if run_inline:
            _execute_job_worker(job.id, session_factory)
            self.db.expire_all()
            refreshed = self.repo.get_job(job.id)
            return BackgroundJobResponse.model_validate(refreshed or job)

        worker = threading.Thread(
            target=_execute_job_worker,
            args=(job.id, session_factory),
            daemon=True,
        )
        worker.start()
        return BackgroundJobResponse.model_validate(job)

    def get_job(self, job_id: str) -> BackgroundJobResponse:
        job = self.repo.get_job(job_id)
        if job is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Background job '{job_id}' not found.",
            )
        return BackgroundJobResponse.model_validate(job)

    def list_jobs(
        self,
        *,
        source_id: str | None = None,
        job_type: str | None = None,
        status_filter: str | None = None,
        page: int = 1,
        page_size: int = 30,
    ) -> BackgroundJobPageResponse:
        items, total = self.repo.list_jobs(
            source_id=source_id,
            job_type=job_type,
            status=status_filter,
            page=page,
            page_size=page_size,
        )
        return BackgroundJobPageResponse(
            items=[BackgroundJobResponse.model_validate(j) for j in items],
            total=total,
            page=page,
            page_size=page_size,
        )

    def clear_finished_jobs(self, *, source_id: str | None = None) -> int:
        deleted = self.repo.clear_finished_jobs(source_id=source_id)
        self.db.commit()
        return deleted