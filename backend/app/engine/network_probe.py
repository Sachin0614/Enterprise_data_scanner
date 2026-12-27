from dataclasses import dataclass, field
import errno
import os
from pathlib import Path
import threading
import time
from typing import Any


@dataclass
class ProbeOutcome:
    raw_location: str
    normalized_location: str
    is_unc_path: bool
    reachable: bool
    readable: bool
    status: str
    latency_ms: int
    attempts: int
    sample_entries: list[str] = field(default_factory=list)
    error_message: str | None = None


def normalize_network_location(raw_location: str) -> tuple[str, bool, str | None]:
    """Normalize UNC (\\\\server\\share, //server/share, smb://server/share) or mounted paths."""
    cleaned = raw_location.strip().strip('"').strip("'")
    if not cleaned:
        return "", False, "Network location cannot be empty."

    lower = cleaned.lower()
    is_unc = False

    if lower.startswith("smb://"):
        body = cleaned[6:].replace("/", "\\").lstrip("\\")
        parts = [p for p in body.split("\\") if p]
        if len(parts) < 2:
            return cleaned, True, "SMB/UNC path must include both host and share name (e.g. \\\\server\\share)."
        normalized = "\\\\" + "\\".join(parts)
        return normalized, True, None

    if cleaned.startswith("\\\\") or cleaned.startswith("//"):
        is_unc = True
        body = cleaned.lstrip("\\/").replace("/", "\\")
        parts = [p for p in body.split("\\") if p]
        if len(parts) < 2:
            return cleaned, True, "UNC path must include both server and share name (e.g. \\\\server\\share)."
        normalized = "\\\\" + "\\".join(parts)
        return normalized, True, None

    normalized = os.path.normpath(str(Path(cleaned).expanduser()))
    return normalized, is_unc, None


def _single_probe_attempt(
    target_path: str,
    timeout_seconds: int,
    sample_limit: int,
) -> dict[str, Any]:
    """Run a single directory reachability & readability check inside a daemon thread."""
    result: dict[str, Any] = {
        "completed": False,
        "reachable": False,
        "readable": False,
        "status": "timeout",
        "sample_entries": [],
        "error_message": None,
    }

    def _worker() -> None:
        try:
            if not os.path.exists(target_path):
                result["status"] = "unreachable"
                result["error_message"] = f"Path '{target_path}' does not exist or share is unreachable."
                result["completed"] = True
                return

            if not os.path.isdir(target_path):
                result["reachable"] = True
                result["status"] = "invalid_path"
                result["error_message"] = f"Path '{target_path}' is not a directory."
                result["completed"] = True
                return

            entries: list[str] = []
            with os.scandir(target_path) as it:
                for entry in it:
                    if sample_limit > 0 and len(entries) < sample_limit:
                        entries.append(entry.name)
                    if sample_limit == 0 or len(entries) >= sample_limit:
                        break

            result["reachable"] = True
            result["readable"] = True
            result["status"] = "reachable"
            result["sample_entries"] = entries
            result["error_message"] = None
            result["completed"] = True
        except PermissionError as exc:
            result["reachable"] = True
            result["readable"] = False
            result["status"] = "permission_denied"
            result["error_message"] = f"Permission denied accessing '{target_path}': {exc}"
            result["completed"] = True
        except OSError as exc:
            win_err = getattr(exc, "winerror", None)
            if exc.errno in {errno.EACCES, errno.EPERM} or win_err in {5, 1326, 1219}:
                result["reachable"] = True
                result["readable"] = False
                result["status"] = "permission_denied"
                result["error_message"] = f"Access denied to network share '{target_path}': {exc}"
            else:
                result["reachable"] = False
                result["readable"] = False
                result["status"] = "unreachable"
                result["error_message"] = f"Failed to reach '{target_path}': {exc}"
            result["completed"] = True
        except Exception as exc:
            result["reachable"] = False
            result["readable"] = False
            result["status"] = "unreachable"
            result["error_message"] = str(exc)
            result["completed"] = True

    thread = threading.Thread(target=_worker, daemon=True)
    thread.start()
    thread.join(timeout=max(0.1, float(timeout_seconds)))

    if not result["completed"]:
        return {
            "completed": False,
            "reachable": False,
            "readable": False,
            "status": "timeout",
            "sample_entries": [],
            "error_message": f"Probe timed out after {timeout_seconds}s for '{target_path}'.",
        }
    return result


def probe_network_location(
    raw_location: str,
    *,
    timeout_seconds: int = 5,
    max_retries: int = 2,
    sample_limit: int = 5,
) -> ProbeOutcome:
    started = time.perf_counter()
    normalized, is_unc, validation_error = normalize_network_location(raw_location)
    if validation_error:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return ProbeOutcome(
            raw_location=raw_location,
            normalized_location=normalized,
            is_unc_path=is_unc,
            reachable=False,
            readable=False,
            status="invalid_path",
            latency_ms=elapsed_ms,
            attempts=1,
            sample_entries=[],
            error_message=validation_error,
        )

    total_attempts = max(1, max_retries + 1)
    last_attempt: dict[str, Any] = {}
    attempts_used = 0

    for attempt in range(1, total_attempts + 1):
        attempts_used = attempt
        last_attempt = _single_probe_attempt(
            normalized,
            timeout_seconds=timeout_seconds,
            sample_limit=sample_limit,
        )
        if last_attempt["status"] in {"reachable", "permission_denied", "invalid_path"}:
            break
        if attempt < total_attempts:
            time.sleep(0.15)

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return ProbeOutcome(
        raw_location=raw_location,
        normalized_location=normalized,
        is_unc_path=is_unc,
        reachable=bool(last_attempt.get("reachable", False)),
        readable=bool(last_attempt.get("readable", False)),
        status=str(last_attempt.get("status", "unreachable")),
        latency_ms=elapsed_ms,
        attempts=attempts_used,
        sample_entries=list(last_attempt.get("sample_entries", [])),
        error_message=last_attempt.get("error_message"),
    )