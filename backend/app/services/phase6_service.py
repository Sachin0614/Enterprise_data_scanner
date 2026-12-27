import ipaddress
import json
import os
import socket
import threading
import time
from typing import Any
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request

from fastapi import HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.rbac import is_rbac_enabled
from app.db.base import utcnow
from app.db.models import (
    DEFAULT_IGNORE_PATTERNS,
    DataSource,
    PolicyRule,
    WebhookEndpoint,
)
from app.engine.network_probe import (
    ProbeOutcome,
    normalize_network_location,
    probe_network_location,
)
from app.repositories.webhook_repo import WebhookRepository
from app.schemas.phase6 import (
    NetworkProbeRequest,
    NetworkProbeResponse,
    NetworkSourceCreateRequest,
    NetworkSourceResponse,
    SystemReadinessResponse,
    WebhookDispatchResult,
    WebhookEndpointCreate,
    WebhookEndpointResponse,
    WebhookEndpointUpdate,
)


def _allow_private_webhooks() -> bool:
    raw = os.getenv("EDS_ALLOW_PRIVATE_WEBHOOKS", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def _is_restricted_ip(raw_ip: str) -> bool:
    try:
        ip = ipaddress.ip_address(raw_ip)
    except ValueError:
        return False
    return bool(
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def _validate_http_url(url: str) -> str:
    cleaned = url.strip()
    parsed = urllib_parse.urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_url must be a valid http:// or https:// URL.",
        )

    if not _allow_private_webhooks():
        host = parsed.hostname.strip().lower()
        if host in {"localhost"} or host.endswith(".localhost") or host.endswith(".local"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Private or loopback webhook URLs are blocked when EDS_ALLOW_PRIVATE_WEBHOOKS=false.",
            )
        if _is_restricted_ip(host):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Private, loopback, or link-local IP webhook targets are blocked.",
            )
        try:
            infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
            for info in infos:
                resolved_ip = info[4][0]
                if _is_restricted_ip(resolved_ip):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Webhook hostname resolves to a restricted private/loopback IP.",
                    )
        except HTTPException:
            raise
        except OSError:
            pass

    return cleaned


def _to_probe_response(outcome: ProbeOutcome) -> NetworkProbeResponse:
    return NetworkProbeResponse(
        raw_location=outcome.raw_location,
        normalized_location=outcome.normalized_location,
        is_unc_path=outcome.is_unc_path,
        reachable=outcome.reachable,
        readable=outcome.readable,
        status=outcome.status,  # type: ignore[arg-type]
        latency_ms=outcome.latency_ms,
        attempts=outcome.attempts,
        sample_entries=outcome.sample_entries,
        error_message=outcome.error_message,
        checked_at=utcnow(),
    )


def _to_webhook_response(ep: WebhookEndpoint) -> WebhookEndpointResponse:
    return WebhookEndpointResponse(
        id=ep.id,
        name=ep.name,
        target_url=ep.target_url,
        events=list(ep.events_json or []),
        secret_header=ep.secret_header,
        has_secret_token=bool(ep.secret_token),
        timeout_seconds=ep.timeout_seconds,
        is_active=ep.is_active,
        last_status_code=ep.last_status_code,
        last_error=ep.last_error,
        last_triggered_at=ep.last_triggered_at,
        created_at=ep.created_at,
        updated_at=ep.updated_at,
    )


def _to_network_source_response(
    source: DataSource,
    probe: NetworkProbeResponse | None = None,
) -> NetworkSourceResponse:
    return NetworkSourceResponse(
        id=source.id,
        name=source.name,
        source_type=source.source_type,
        normalized_location=source.normalized_location,
        status=source.status,
        probe_timeout_seconds=source.probe_timeout_seconds,
        last_probe_status=source.last_probe_status,
        last_probe_latency_ms=source.last_probe_latency_ms,
        last_probed_at=source.last_probed_at,
        last_probe_error=source.last_probe_error,
        probe=probe,
    )


class Phase6Service:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.webhook_repo = WebhookRepository(db)

    # --- Network Folder Probing & Source Registration ---

    def probe_location(self, payload: NetworkProbeRequest) -> NetworkProbeResponse:
        outcome = probe_network_location(
            payload.location,
            timeout_seconds=payload.timeout_seconds,
            max_retries=payload.max_retries,
            sample_limit=payload.sample_limit,
        )
        return _to_probe_response(outcome)

    def list_source_connectivity(self) -> list[NetworkSourceResponse]:
        sources = list(
            self.db.execute(
                select(DataSource).order_by(DataSource.created_at.desc())
            )
            .scalars()
            .all()
        )
        return [_to_network_source_response(src) for src in sources]

    def create_network_source(
        self, payload: NetworkSourceCreateRequest
    ) -> NetworkSourceResponse:
        normalized, is_unc, validation_error = normalize_network_location(
            payload.location
        )
        if validation_error:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=validation_error,
            )

        existing = self.db.execute(
            select(DataSource).where(
                DataSource.source_type == "network_share",
                DataSource.normalized_location == normalized,
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Network source '{normalized}' is already registered.",
            )

        probe_res: NetworkProbeResponse | None = None
        source_status = "active"
        last_probe_status: str | None = None
        last_probe_latency_ms: int | None = None
        last_probed_at = None
        last_probe_error: str | None = None

        if payload.verify_connectivity:
            outcome = probe_network_location(
                normalized,
                timeout_seconds=payload.probe_timeout_seconds,
                max_retries=1,
                sample_limit=5,
            )
            probe_res = _to_probe_response(outcome)
            if not (outcome.reachable and outcome.readable):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=outcome.error_message
                    or f"Network share connectivity probe failed ({outcome.status}).",
                )
            last_probe_status = outcome.status
            last_probe_latency_ms = outcome.latency_ms
            last_probed_at = probe_res.checked_at
            last_probe_error = outcome.error_message
        else:
            source_status = "pending_probe"

        now = utcnow()
        source = DataSource(
            name=payload.name.strip(),
            source_type="network_share",
            normalized_location=normalized,
            config_json={"is_unc_path": is_unc, **(payload.config or {})},
            ignore_patterns_json=(
                list(payload.ignore_patterns)
                if payload.ignore_patterns is not None
                else list(DEFAULT_IGNORE_PATTERNS)
            ),
            max_depth=payload.max_depth,
            max_file_size_bytes=payload.max_file_size_bytes,
            probe_timeout_seconds=payload.probe_timeout_seconds,
            last_probe_status=last_probe_status,
            last_probe_latency_ms=last_probe_latency_ms,
            last_probed_at=last_probed_at,
            last_probe_error=last_probe_error,
            status=source_status,
            created_at=now,
            updated_at=now,
        )
        self.db.add(source)
        self.db.commit()
        self.db.refresh(source)
        return _to_network_source_response(source, probe=probe_res)

    def probe_existing_source(
        self,
        source_id: str,
        *,
        timeout_seconds: int | None = None,
        max_retries: int = 1,
    ) -> NetworkSourceResponse:
        source = self.db.get(DataSource, source_id)
        if source is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Source '{source_id}' not found.",
            )

        effective_timeout = timeout_seconds or source.probe_timeout_seconds or 5
        outcome = probe_network_location(
            source.normalized_location,
            timeout_seconds=effective_timeout,
            max_retries=max_retries,
            sample_limit=5,
        )
        probe_res = _to_probe_response(outcome)

        source.last_probe_status = outcome.status
        source.last_probe_latency_ms = outcome.latency_ms
        source.last_probed_at = probe_res.checked_at
        source.last_probe_error = outcome.error_message
        source.status = (
            "active" if (outcome.reachable and outcome.readable) else "degraded"
        )
        source.updated_at = utcnow()

        self.db.commit()
        self.db.refresh(source)

        if not (outcome.reachable and outcome.readable):
            self.dispatch_event_async(
                "network_probe_failed",
                {
                    "source_id": source.id,
                    "source_name": source.name,
                    "location": source.normalized_location,
                    "status": outcome.status,
                    "error": outcome.error_message,
                },
            )

        return _to_network_source_response(source, probe=probe_res)

    # --- Webhook Integrations ---

    def list_webhooks(self, *, active_only: bool = False) -> list[WebhookEndpointResponse]:
        endpoints = self.webhook_repo.list_endpoints(active_only=active_only)
        return [_to_webhook_response(ep) for ep in endpoints]

    def create_webhook(self, payload: WebhookEndpointCreate) -> WebhookEndpointResponse:
        if self.webhook_repo.get_by_name(payload.name.strip()) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Webhook endpoint '{payload.name}' already exists.",
            )
        target_url = _validate_http_url(payload.target_url)
        ep = self.webhook_repo.create_endpoint(
            name=payload.name.strip(),
            target_url=target_url,
            events=list(dict.fromkeys(payload.events)),
            secret_header=(payload.secret_header or "X-EDS-Token").strip(),
            secret_token=payload.secret_token.strip() if payload.secret_token else None,
            timeout_seconds=payload.timeout_seconds,
            is_active=payload.is_active,
        )
        self.db.commit()
        self.db.refresh(ep)
        return _to_webhook_response(ep)

    def update_webhook(
        self, webhook_id: str, payload: WebhookEndpointUpdate
    ) -> WebhookEndpointResponse:
        ep = self.webhook_repo.get_endpoint(webhook_id)
        if ep is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Webhook endpoint '{webhook_id}' not found.",
            )

        if payload.target_url is not None:
            ep.target_url = _validate_http_url(payload.target_url)
        if payload.events is not None:
            ep.events_json = list(dict.fromkeys(payload.events))
        if payload.secret_header is not None:
            ep.secret_header = payload.secret_header.strip() or None
        if payload.secret_token is not None:
            ep.secret_token = payload.secret_token.strip() or None
        if payload.timeout_seconds is not None:
            ep.timeout_seconds = payload.timeout_seconds
        if payload.is_active is not None:
            ep.is_active = payload.is_active
        ep.updated_at = utcnow()

        self.db.commit()
        self.db.refresh(ep)
        return _to_webhook_response(ep)

    def delete_webhook(self, webhook_id: str) -> None:
        ep = self.webhook_repo.get_endpoint(webhook_id)
        if ep is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Webhook endpoint '{webhook_id}' not found.",
            )
        self.webhook_repo.delete_endpoint(ep)
        self.db.commit()

    def _deliver_single_webhook(
        self,
        ep: WebhookEndpoint,
        event_type: str,
        data: dict[str, Any],
    ) -> WebhookDispatchResult:
        started = time.perf_counter()
        body = json.dumps(
            {
                "event_type": event_type,
                "timestamp": utcnow().isoformat(),
                "source": "enterprise-data-scanner",
                "data": data,
            }
        ).encode("utf-8")

        headers = {
            "Content-Type": "application/json",
            "User-Agent": f"Enterprise-Data-Scanner/{settings.app_version}",
        }
        if ep.secret_token:
            header_name = (ep.secret_header or "X-EDS-Token").strip()
            headers[header_name] = ep.secret_token

        req = urllib_request.Request(
            ep.target_url,
            data=body,
            headers=headers,
            method="POST",
        )

        status_code: int | None = None
        error_msg: str | None = None
        delivered = False

        try:
            with urllib_request.urlopen(req, timeout=ep.timeout_seconds) as resp:
                status_code = int(resp.getcode() or 200)
                delivered = 200 <= status_code < 300
                if not delivered:
                    error_msg = f"Non-2xx response: HTTP {status_code}"
        except urllib_error.HTTPError as exc:
            status_code = int(exc.code)
            error_msg = f"HTTP {exc.code}: {exc.reason}"
        except Exception as exc:
            error_msg = str(exc)

        latency_ms = int((time.perf_counter() - started) * 1000)
        self.webhook_repo.record_delivery(
            ep,
            status_code=status_code,
            error_message=error_msg,
        )
        return WebhookDispatchResult(
            endpoint_id=ep.id,
            endpoint_name=ep.name,
            event_type=event_type,
            delivered=delivered,
            status_code=status_code,
            latency_ms=latency_ms,
            error_message=error_msg,
        )

    def test_webhook(self, webhook_id: str) -> WebhookDispatchResult:
        ep = self.webhook_repo.get_endpoint(webhook_id)
        if ep is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Webhook endpoint '{webhook_id}' not found.",
            )
        result = self._deliver_single_webhook(
            ep,
            "test_ping",
            {"message": "Enterprise Data Scanner webhook connectivity test"},
        )
        self.db.commit()
        return result

    def dispatch_event(
        self,
        event_type: str,
        data: dict[str, Any],
    ) -> list[WebhookDispatchResult]:
        active_endpoints = self.webhook_repo.list_endpoints(active_only=True)
        results: list[WebhookDispatchResult] = []
        for ep in active_endpoints:
            subscribed = set(ep.events_json or [])
            if event_type in subscribed or event_type == "test_ping":
                results.append(self._deliver_single_webhook(ep, event_type, data))
        if results:
            self.db.commit()
        return results

    def dispatch_event_async(
        self,
        event_type: str,
        data: dict[str, Any],
    ) -> None:
        active_endpoints = self.webhook_repo.list_endpoints(active_only=True)
        has_subscribers = any(
            event_type in set(ep.events_json or []) or event_type == "test_ping"
            for ep in active_endpoints
        )
        if not has_subscribers:
            return

        session_factory = sessionmaker(
            bind=self.db.get_bind(),
            autocommit=False,
            autoflush=False,
        )

        def _worker() -> None:
            session = session_factory()
            try:
                Phase6Service(session).dispatch_event(event_type, data)
            except Exception:
                session.rollback()
            finally:
                session.close()

        threading.Thread(target=_worker, daemon=True).start()

    # --- System & Integration Readiness ---

    def get_system_readiness(self) -> SystemReadinessResponse:
        database_ok = False
        alembic_revision: str | None = None

        try:
            self.db.execute(text("SELECT 1"))
            database_ok = True
        except Exception:
            database_ok = False

        if database_ok:
            try:
                rev_row = self.db.execute(
                    text("SELECT version_num FROM alembic_version LIMIT 1")
                ).first()
                if rev_row:
                    alembic_revision = str(rev_row[0])
            except Exception:
                alembic_revision = None

        total_sources = int(
            self.db.execute(select(func.count(DataSource.id))).scalar_one() or 0
        )
        network_sources = int(
            self.db.execute(
                select(func.count(DataSource.id)).where(
                    DataSource.source_type == "network_share"
                )
            ).scalar_one()
            or 0
        )
        active_webhooks = int(
            self.db.execute(
                select(func.count(WebhookEndpoint.id)).where(
                    WebhookEndpoint.is_active.is_(True)
                )
            ).scalar_one()
            or 0
        )
        active_policy_rules = int(
            self.db.execute(
                select(func.count(PolicyRule.id)).where(PolicyRule.is_active.is_(True))
            ).scalar_one()
            or 0
        )

        return SystemReadinessResponse(
            status="ready" if database_ok else "degraded",
            app_version=settings.app_version,
            database_ok=database_ok,
            alembic_revision=alembic_revision,
            rbac_enabled=is_rbac_enabled(),
            total_sources=total_sources,
            network_sources=network_sources,
            active_webhooks=active_webhooks,
            active_policy_rules=active_policy_rules,
            openapi_url="/openapi.json",
            checked_at=utcnow(),
        )