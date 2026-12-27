from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.base import utcnow
from app.db.models import WebhookEndpoint


class WebhookRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_endpoints(self, *, active_only: bool = False) -> list[WebhookEndpoint]:
        stmt = select(WebhookEndpoint)
        if active_only:
            stmt = stmt.where(WebhookEndpoint.is_active.is_(True))
        stmt = stmt.order_by(WebhookEndpoint.created_at.desc())
        return list(self.db.execute(stmt).scalars().all())

    def get_endpoint(self, webhook_id: str) -> WebhookEndpoint | None:
        return self.db.get(WebhookEndpoint, webhook_id)

    def get_by_name(self, name: str) -> WebhookEndpoint | None:
        stmt = select(WebhookEndpoint).where(WebhookEndpoint.name == name)
        return self.db.execute(stmt).scalar_one_or_none()

    def create_endpoint(
        self,
        *,
        name: str,
        target_url: str,
        events: list[str],
        secret_header: str | None,
        secret_token: str | None,
        timeout_seconds: int,
        is_active: bool,
    ) -> WebhookEndpoint:
        now = utcnow()
        endpoint = WebhookEndpoint(
            name=name,
            target_url=target_url,
            events_json=events,
            secret_header=secret_header,
            secret_token=secret_token,
            timeout_seconds=timeout_seconds,
            is_active=is_active,
            created_at=now,
            updated_at=now,
        )
        self.db.add(endpoint)
        self.db.flush()
        return endpoint

    def delete_endpoint(self, endpoint: WebhookEndpoint) -> None:
        self.db.delete(endpoint)
        self.db.flush()

    def record_delivery(
        self,
        endpoint: WebhookEndpoint,
        *,
        status_code: int | None,
        error_message: str | None,
    ) -> None:
        now = utcnow()
        endpoint.last_status_code = status_code
        endpoint.last_error = error_message[:1000] if error_message else None
        endpoint.last_triggered_at = now
        endpoint.updated_at = now
        self.db.flush()