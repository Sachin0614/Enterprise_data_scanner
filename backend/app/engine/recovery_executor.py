from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import shutil
import uuid

HASH_CHUNK_SIZE = 64 * 1024  # 64 KB streaming chunks
SUPPORTED_ACTIONS = {"copy", "quarantine", "restore", "verify"}


@dataclass
class ActionExecutionResult:
    status: str  # dry_run_ok | completed | skipped | failed
    source_path: str
    target_path: str
    expected_sha256: str | None = None
    actual_sha256: str | None = None
    hash_verified: bool | None = None
    bytes_transferred: int = 0
    message: str = ""


def compute_file_sha256(file_path: Path) -> str:
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while True:
            chunk = handle.read(HASH_CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _same_path(a: Path, b: Path) -> bool:
    return os.path.normcase(os.path.abspath(str(a))) == os.path.normcase(
        os.path.abspath(str(b))
    )


def execute_recovery_action(
    *,
    action_type: str,
    source_path_str: str,
    target_path_str: str,
    expected_sha256: str | None = None,
    dry_run: bool = True,
    overwrite: bool = False,
) -> ActionExecutionResult:
    action = (action_type or "").strip().lower()
    src = Path(source_path_str)
    dst = Path(target_path_str)

    if action not in SUPPORTED_ACTIONS:
        return ActionExecutionResult(
            status="failed",
            source_path=source_path_str,
            target_path=target_path_str,
            expected_sha256=expected_sha256,
            message=f"Unsupported recovery action '{action_type}'.",
        )

    if not src.exists() or not src.is_file():
        return ActionExecutionResult(
            status="failed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            message="Source file does not exist or is not accessible.",
        )

    try:
        src_size = src.stat().st_size
    except OSError as exc:
        return ActionExecutionResult(
            status="failed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            message=f"Cannot stat source file: {exc}",
        )

    # Verify action: read-only integrity check against stored SHA-256
    if action == "verify":
        if dry_run:
            return ActionExecutionResult(
                status="dry_run_ok",
                source_path=str(src),
                target_path=str(dst),
                expected_sha256=expected_sha256,
                bytes_transferred=0,
                message=f"Dry-run OK: would verify SHA-256 for {src.name} ({src_size} bytes).",
            )
        try:
            live_hash = compute_file_sha256(src)
        except OSError as exc:
            return ActionExecutionResult(
                status="failed",
                source_path=str(src),
                target_path=str(dst),
                expected_sha256=expected_sha256,
                message=f"Failed to read file for verification: {exc}",
            )

        if expected_sha256 and live_hash != expected_sha256:
            return ActionExecutionResult(
                status="failed",
                source_path=str(src),
                target_path=str(dst),
                expected_sha256=expected_sha256,
                actual_sha256=live_hash,
                hash_verified=False,
                bytes_transferred=0,
                message="SHA-256 mismatch: file content changed since scan.",
            )

        return ActionExecutionResult(
            status="completed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256 or live_hash,
            actual_sha256=live_hash,
            hash_verified=True,
            bytes_transferred=0,
            message="SHA-256 integrity verified.",
        )

    # Transfer actions: copy | quarantine | restore (always non-destructive to source)
    if not target_path_str or not target_path_str.strip():
        return ActionExecutionResult(
            status="failed",
            source_path=str(src),
            target_path=target_path_str,
            expected_sha256=expected_sha256,
            message="Target path is empty.",
        )

    if dst.exists() and dst.is_dir():
        dst = dst / src.name

    if _same_path(src, dst):
        return ActionExecutionResult(
            status="failed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            message="Target path cannot be identical to source path.",
        )

    if dst.exists() and not overwrite:
        return ActionExecutionResult(
            status="skipped",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            message="Target already exists and overwrite is disabled.",
        )

    if dry_run:
        note = (
            "Dry-run OK: would isolate non-destructive copy to quarantine path."
            if action == "quarantine"
            else f"Dry-run OK: would {action} {src_size} bytes to target path."
        )
        return ActionExecutionResult(
            status="dry_run_ok",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            bytes_transferred=src_size,
            message=note,
        )

    tmp_path: Path | None = None
    try:
        source_hash = expected_sha256 or compute_file_sha256(src)
        dst.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dst.parent / f".{dst.name}.{uuid.uuid4().hex[:8]}.recovery.tmp"

        shutil.copy2(src, tmp_path)
        actual_hash = compute_file_sha256(tmp_path)

        if actual_hash != source_hash:
            tmp_path.unlink(missing_ok=True)
            return ActionExecutionResult(
                status="failed",
                source_path=str(src),
                target_path=str(dst),
                expected_sha256=source_hash,
                actual_sha256=actual_hash,
                hash_verified=False,
                bytes_transferred=0,
                message="Post-transfer SHA-256 verification failed; staged file discarded.",
            )

        os.replace(tmp_path, dst)
        tmp_path = None
        written_size = dst.stat().st_size
        msg = (
            "Non-destructive quarantine copy created and SHA-256 verified."
            if action == "quarantine"
            else f"Action '{action}' completed and SHA-256 verified."
        )
        return ActionExecutionResult(
            status="completed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=source_hash,
            actual_sha256=actual_hash,
            hash_verified=True,
            bytes_transferred=written_size,
            message=msg,
        )
    except OSError as exc:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
        return ActionExecutionResult(
            status="failed",
            source_path=str(src),
            target_path=str(dst),
            expected_sha256=expected_sha256,
            bytes_transferred=0,
            message=f"File transfer error: {exc}",
        )