from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import BackgroundJob


class BackgroundJobsRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create_job(
        self,
        *,
        job_type: str,
        source_id: str | None,
        payload_json: dict[str, Any],
        created_by: str | None = None,
    ) -> BackgroundJob:
        job = BackgroundJob(
            job_type=job_type,
            source_id=source_id,
            status="queued",
            progress_pct=0,
            payload_json=payload_json,
            created_by=created_by,
            created_at=utcnow(),
        )
        self.db.add(job)
        self.db.flush()
        return job

    def get_job(self, job_id: str) -> BackgroundJob | None:
        return self.db.get(BackgroundJob, job_id)

    def list_jobs(
        self,
        *,
        source_id: str | None = None,
        job_type: str | None = None,
        status: str | None = None,
        page: int = 1,
        page_size: int = 30,
    ) -> tuple[list[BackgroundJob], int]:
        base = select(BackgroundJob)
        count_stmt = select(func.count(BackgroundJob.id))

        if source_id:
            base = base.where(BackgroundJob.source_id == source_id)
            count_stmt = count_stmt.where(BackgroundJob.source_id == source_id)
        if job_type:
            base = base.where(BackgroundJob.job_type == job_type)
            count_stmt = count_stmt.where(BackgroundJob.job_type == job_type)
        if status:
            base = base.where(BackgroundJob.status == status)
            count_stmt = count_stmt.where(BackgroundJob.status == status)

        total = int(self.db.execute(count_stmt).scalar_one() or 0)
        items = list(
            self.db.execute(
                base.order_by(BackgroundJob.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
            .scalars()
            .all()
        )
        return items, total

    def mark_running(self, job: BackgroundJob, progress_pct: int = 10) -> None:
        job.status = "running"
        job.progress_pct = progress_pct
        job.started_at = utcnow()
        job.error_message = None
        self.db.flush()

    def mark_completed(self, job: BackgroundJob, result_json: dict[str, Any]) -> None:
        job.status = "completed"
        job.progress_pct = 100
        job.result_json = result_json
        job.finished_at = utcnow()
        self.db.flush()

    def mark_failed(self, job: BackgroundJob, error_message: str) -> None:
        job.status = "failed"
        job.error_message = error_message[:2000]
        job.finished_at = utcnow()
        self.db.flush()

    def clear_finished_jobs(self, *, source_id: str | None = None) -> int:
        stmt = delete(BackgroundJob).where(
            BackgroundJob.status.in_(["completed", "failed"])
        )
        if source_id:
            stmt = stmt.where(BackgroundJob.source_id == source_id)
        result = self.db.execute(stmt)
        self.db.flush()
        return int(result.rowcount or 0)