from dataclasses import dataclass
import os
import secrets

from fastapi import Depends, Header, HTTPException, status


ROLE_PERMISSIONS: dict[str, list[str]] = {
    "admin": [
        "read",
        "scan",
        "write_policy",
        "execute_recovery",
        "export_reports",
        "manage_jobs",
    ],
    "analyst": [
        "read",
        "scan",
        "write_policy",
        "export_reports",
        "manage_jobs",
    ],
    "auditor": [
        "read",
        "export_reports",
    ],
}


@dataclass(frozen=True)
class AuthContext:
    rbac_enabled: bool
    role: str
    permissions: list[str]


def is_rbac_enabled() -> bool:
    raw = os.getenv("EDS_RBAC_ENABLED", "false").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _configured_key_map() -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    env_bindings = (
        ("EDS_ADMIN_API_KEY", "admin"),
        ("EDS_ANALYST_API_KEY", "analyst"),
        ("EDS_AUDITOR_API_KEY", "auditor"),
    )
    for env_var, role in env_bindings:
        key_val = os.getenv(env_var, "").strip()
        if key_val:
            pairs.append((key_val, role))
    return pairs


def resolve_auth_context(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> AuthContext:
    if not is_rbac_enabled():
        return AuthContext(
            rbac_enabled=False,
            role="admin",
            permissions=list(ROLE_PERMISSIONS["admin"]),
        )

    configured = _configured_key_map()
    if not configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="RBAC is enabled but no EDS_*_API_KEY environment variables are configured.",
        )

    provided = (x_api_key or "").strip()
    if not provided:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-API-Key header.",
        )

    for expected_key, role in configured:
        if secrets.compare_digest(provided, expected_key):
            return AuthContext(
                rbac_enabled=True,
                role=role,
                permissions=list(ROLE_PERMISSIONS[role]),
            )

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid X-API-Key.",
    )


def require_permission(permission: str):
    def _guard(ctx: AuthContext = Depends(resolve_auth_context)) -> AuthContext:
        if permission not in ctx.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{ctx.role}' does not have '{permission}' permission.",
            )
        return ctx

    return _guard