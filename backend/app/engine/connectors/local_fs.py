from collections.abc import Iterator
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
from typing import Any

from app.engine.classifier import FileTypeClassifier
from app.engine.connectors.base import BaseSourceConnector
from app.engine.contracts import (
    ConnectionValidationResult,
    DiscoveredAssetDTO,
    DiscoveryErrorDTO,
)


def _to_os_path(path_str: str) -> str:
    """Enable Windows extended-length path access when paths approach 260 chars."""
    if os.name == "nt" and len(path_str) >= 240 and not path_str.startswith("\\\\?\\"):
        if path_str.startswith("\\\\"):
            return "\\\\?\\UNC\\" + path_str[2:]
        return "\\\\?\\" + path_str
    return path_str


def _to_display_path(path_str: str) -> str:
    """Strip internal Windows extended-length prefixes for clean UI/API output."""
    if path_str.startswith("\\\\?\\UNC\\"):
        return "\\\\" + path_str[8:]
    if path_str.startswith("\\\\?\\"):
        return path_str[4:]
    return path_str


def _timestamp_to_utc(ts: float | None) -> datetime | None:
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(ts, tz=timezone.utc)
    except (OSError, OverflowError, ValueError):
        return None


def _compute_fingerprint(canonical_path: str, size_bytes: int, mtime_ns: int) -> str:
    """Fast metadata-based fingerprint used for Phase 4 incremental change checks."""
    raw = f"{canonical_path}|{size_bytes}|{mtime_ns}".encode("utf-8", errors="replace")
    return hashlib.sha256(raw).hexdigest()[:32]


class LocalFilesystemConnector(BaseSourceConnector):
    """Read-only, fault-tolerant iterative local directory discovery connector."""

    source_type = "local_folder"

    def __init__(self, classifier: FileTypeClassifier | None = None) -> None:
        self.classifier = classifier or FileTypeClassifier()

    def validate_connection(self, config: dict[str, Any]) -> ConnectionValidationResult:
        raw_path = str(config.get("root_path", "")).strip()
        if not raw_path or "\x00" in raw_path:
            return ConnectionValidationResult(
                is_valid=False,
                message="A valid local folder path is required.",
            )

        try:
            resolved = Path(raw_path).expanduser().resolve()
        except OSError as exc:
            return ConnectionValidationResult(
                is_valid=False,
                message=f"Could not resolve path: {exc}",
            )

        normalized = _to_display_path(str(resolved))
        os_path = _to_os_path(normalized)

        if not os.path.exists(os_path):
            return ConnectionValidationResult(
                is_valid=False,
                normalized_location=normalized,
                message=f"Folder does not exist: {normalized}",
            )

        if not os.path.isdir(os_path):
            return ConnectionValidationResult(
                is_valid=False,
                normalized_location=normalized,
                message=f"Path is not a directory: {normalized}",
            )

        try:
            with os.scandir(os_path) as it:
                next(it, None)
        except PermissionError:
            return ConnectionValidationResult(
                is_valid=False,
                normalized_location=normalized,
                message=f"Permission denied reading folder: {normalized}",
            )
        except OSError as exc:
            return ConnectionValidationResult(
                is_valid=False,
                normalized_location=normalized,
                message=f"Unable to read folder: {exc}",
            )

        return ConnectionValidationResult(
            is_valid=True,
            normalized_location=normalized,
            message="Folder is accessible and ready for read-only discovery.",
        )

    def discover(
        self, config: dict[str, Any]
    ) -> Iterator[DiscoveredAssetDTO | DiscoveryErrorDTO]:
        validation = self.validate_connection(config)
        if not validation.is_valid:
            yield DiscoveryErrorDTO(
                target_path=str(config.get("root_path", "")),
                error_code="SOURCE_UNAVAILABLE",
                error_message=validation.message,
            )
            return

        root_display = validation.normalized_location
        stack: list[str] = [root_display]
        visited_realpaths: set[str] = set()
        visited_inodes: set[tuple[int, int]] = set()

        while stack:
            current_display = stack.pop()
            current_os = _to_os_path(current_display)

            # Loop detection for symlinks and NTFS directory junctions
            try:
                real_dir = os.path.realpath(current_os)
                real_key = os.path.normcase(_to_display_path(real_dir))
                dir_stat = os.stat(current_os)
                inode_key = (
                    (dir_stat.st_dev, dir_stat.st_ino)
                    if dir_stat.st_ino != 0
                    else None
                )
            except PermissionError as exc:
                yield DiscoveryErrorDTO(
                    target_path=current_display,
                    error_code="PERMISSION_DENIED",
                    error_message=str(exc),
                )
                continue
            except OSError as exc:
                yield DiscoveryErrorDTO(
                    target_path=current_display,
                    error_code="DIRECTORY_STAT_ERROR",
                    error_message=str(exc),
                )
                continue

            if real_key in visited_realpaths or (inode_key and inode_key in visited_inodes):
                yield DiscoveryErrorDTO(
                    target_path=current_display,
                    error_code="SYMLINK_LOOP_SKIPPED",
                    error_message="Skipped circular directory link to prevent infinite recursion.",
                )
                continue

            visited_realpaths.add(real_key)
            if inode_key:
                visited_inodes.add(inode_key)

            try:
                with os.scandir(current_os) as entries:
                    subdirs: list[str] = []
                    for entry in entries:
                        entry_display = _to_display_path(entry.path)
                        entry_os = _to_os_path(entry_display)

                        try:
                            is_symlink = entry.is_symlink()
                            if entry.is_dir(follow_symlinks=True):
                                subdirs.append(entry_display)
                                continue

                            if not entry.is_file(follow_symlinks=True):
                                continue

                            st = entry.stat(follow_symlinks=True)
                        except PermissionError as exc:
                            yield DiscoveryErrorDTO(
                                target_path=entry_display,
                                error_code="PERMISSION_DENIED",
                                error_message=str(exc),
                            )
                            continue
                        except FileNotFoundError as exc:
                            yield DiscoveryErrorDTO(
                                target_path=entry_display,
                                error_code="BROKEN_LINK_OR_MISSING",
                                error_message=str(exc),
                            )
                            continue
                        except OSError as exc:
                            yield DiscoveryErrorDTO(
                                target_path=entry_display,
                                error_code="FILE_STAT_ERROR",
                                error_message=str(exc),
                            )
                            continue

                        classification = self.classifier.classify(
                            file_name=entry.name,
                            os_file_path=entry_os,
                            size_bytes=st.st_size,
                        )

                        try:
                            rel_path = os.path.relpath(entry_display, root_display)
                        except ValueError:
                            rel_path = entry.name

                        metadata: dict[str, Any] = {
                            "parent_directory": current_display,
                            "is_symlink": is_symlink,
                            "is_empty": st.st_size == 0,
                            "is_temp_lock": classification.is_temp_lock,
                            "is_legacy_format": classification.is_legacy_format,
                            "signature_match": classification.signature_match,
                            "signature_note": classification.signature_note,
                            "extraction_phase_status": (
                                "pending_phase_2_3_extraction"
                                if classification.is_supported
                                else "not_applicable"
                            ),
                        }

                        yield DiscoveredAssetDTO(
                            asset_type="file",
                            name=entry.name,
                            canonical_path=entry_display,
                            relative_path=rel_path,
                            extension=classification.extension,
                            mime_type=classification.mime_type,
                            category=classification.category,
                            is_supported=classification.is_supported,
                            size_bytes=st.st_size,
                            source_created_at=_timestamp_to_utc(getattr(st, "st_ctime", None)),
                            source_modified_at=_timestamp_to_utc(getattr(st, "st_mtime", None)),
                            fingerprint=_compute_fingerprint(
                                entry_display, st.st_size, st.st_mtime_ns
                            ),
                            discovery_status="discovered",
                            metadata_json=metadata,
                        )

                    # Push in reverse sorted order for deterministic depth-first traversal
                    for subdir in sorted(subdirs, reverse=True):
                        stack.append(subdir)

            except PermissionError as exc:
                yield DiscoveryErrorDTO(
                    target_path=current_display,
                    error_code="PERMISSION_DENIED",
                    error_message=str(exc),
                )
            except OSError as exc:
                yield DiscoveryErrorDTO(
                    target_path=current_display,
                    error_code="DIRECTORY_READ_ERROR",
                    error_message=str(exc),
                )