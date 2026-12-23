from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any


class FileCategory(str, Enum):
    TABULAR = "tabular"
    DOCUMENT = "document"
    UNSUPPORTED = "unsupported"
    UNKNOWN = "unknown"


@dataclass(frozen=True)
class ConnectionValidationResult:
    is_valid: bool
    normalized_location: str = ""
    message: str = ""


@dataclass(frozen=True)
class ClassificationResult:
    extension: str
    mime_type: str
    category: FileCategory
    is_supported: bool
    signature_match: bool | None = None
    signature_note: str | None = None
    is_temp_lock: bool = False
    is_legacy_format: bool = False


@dataclass(frozen=True)
class DiscoveredAssetDTO:
    asset_type: str
    name: str
    canonical_path: str
    relative_path: str
    extension: str
    mime_type: str
    category: FileCategory
    is_supported: bool
    size_bytes: int
    source_created_at: datetime | None
    source_modified_at: datetime | None
    fingerprint: str
    content_sha256: str | None = None
    triage_status: str = "healthy"
    triage_reason: str | None = None
    discovery_status: str = "discovered"
    metadata_json: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class DiscoveryErrorDTO:
    target_path: str
    error_code: str
    error_message: str
    error_stage: str = "discovery"