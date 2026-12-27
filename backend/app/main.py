import os
import re
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import event
from sqlalchemy.engine import Engine

from app.api.phase3 import router as phase3_router
from app.api.phase4_5 import router as phase4_5_router
from app.api.phase6 import router as phase6_router
from app.api.v1.router import api_v1_router
from app.core.config import PROJECT_ROOT, settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import setup_logging
from app.core.rbac import is_rbac_enabled
from app.services.phase6_service import Phase6Service

_SQLITE_WAL_REGISTERED = False
_SCAN_ROUTE_RE = re.compile(r"^/api/v1/sources/([^/]+)/scan/?$")
_RECOVERY_EXEC_RE = re.compile(r"^/api/v1/recovery/execute/?$")


def _enable_sqlite_wal() -> None:
    global _SQLITE_WAL_REGISTERED
    if _SQLITE_WAL_REGISTERED:
        return
    _SQLITE_WAL_REGISTERED = True

    @event.listens_for(Engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        if dbapi_connection.__class__.__module__.startswith("sqlite3"):
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA busy_timeout=5000")
                cursor.execute("PRAGMA foreign_keys=ON")
            finally:
                cursor.close()


def _resolve_role_from_env(api_key: str | None) -> str | None:
    if not api_key:
        return None
    mapping = {
        os.getenv("EDS_ADMIN_API_KEY", "").strip(): "admin",
        os.getenv("EDS_ANALYST_API_KEY", "").strip(): "analyst",
        os.getenv("EDS_AUDITOR_API_KEY", "").strip(): "auditor",
    }
    mapping.pop("", None)
    return mapping.get(api_key.strip())


def _dispatch_api_webhook_async(event_type: str, data: dict) -> None:
    def _worker() -> None:
        try:
            from app.db.session import SessionLocal
        except Exception:
            return
        db = SessionLocal()
        try:
            Phase6Service(db).dispatch_event(event_type, data)
        except Exception:
            db.rollback()
        finally:
            db.close()

    threading.Thread(target=_worker, daemon=True).start()


def _normalize_router_tags() -> None:
    if getattr(phase3_router, "tags", None) == ["phase3"]:
        phase3_router.tags = ["Content & Recovery"]
    for route in phase3_router.routes:
        tags = getattr(route, "tags", None)
        if isinstance(tags, list):
            route.tags = [
                "Content & Recovery" if t == "phase3" else t for t in tags
            ]


def create_app() -> FastAPI:
    setup_logging(settings.log_level)
    _enable_sqlite_wal()
    _normalize_router_tags()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def enterprise_guard_and_events(request: Request, call_next):
        path = request.url.path
        method = request.method.upper()

        # Global RBAC guard across all /api/v1/* routes when enabled
        if (
            path.startswith("/api/v1/")
            and method != "OPTIONS"
            and path not in {"/api/v1/auth/status", "/api/v1/health"}
            and is_rbac_enabled()
        ):
            role = _resolve_role_from_env(request.headers.get("X-API-Key"))
            if role is None:
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Valid X-API-Key header is required."},
                )
            if role == "auditor" and method not in {"GET", "HEAD"}:
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Role 'auditor' has read-only access."},
                )
            if role == "analyst" and (
                method == "DELETE" or _RECOVERY_EXEC_RE.match(path)
            ):
                return JSONResponse(
                    status_code=403,
                    content={
                        "detail": "Role 'analyst' is not permitted for destructive or live recovery actions."
                    },
                )

        response = await call_next(request)

        # Auto-fire outbound webhooks on successful synchronous scan / recovery endpoints
        if method == "POST" and 200 <= response.status_code < 300:
            scan_match = _SCAN_ROUTE_RE.match(path)
            if scan_match:
                _dispatch_api_webhook_async(
                    "scan_completed",
                    {"source_id": scan_match.group(1), "trigger": "api"},
                )
            elif _RECOVERY_EXEC_RE.match(path):
                _dispatch_api_webhook_async(
                    "recovery_completed",
                    {"trigger": "api"},
                )

        return response

    register_exception_handlers(app)
    # Register phase6_router before api_v1_router so static /sources/connectivity
    # matches before wildcard /sources/{source_id}.
    app.include_router(phase6_router, prefix=settings.api_v1_prefix)
    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    app.include_router(phase3_router, prefix=settings.api_v1_prefix)
    app.include_router(phase4_5_router, prefix=settings.api_v1_prefix)

    # Serve compiled frontend bundle automatically if built
    frontend_dist = PROJECT_ROOT / "frontend" / "dist"
    if frontend_dist.is_dir():
        app.mount(
            "/",
            StaticFiles(directory=str(frontend_dist), html=True),
            name="frontend",
        )

    return app


app = create_app()