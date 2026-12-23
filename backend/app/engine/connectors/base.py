from abc import ABC, abstractmethod
from collections.abc import Iterator
from typing import Any

from app.engine.contracts import (
    ConnectionValidationResult,
    DiscoveredAssetDTO,
    DiscoveryErrorDTO,
)


class BaseSourceConnector(ABC):
    """Port interface implemented by all source connectors (Local FS, DB, SMB)."""

    source_type: str

    @abstractmethod
    def validate_connection(self, config: dict[str, Any]) -> ConnectionValidationResult:
        """Validate source configuration and read accessibility."""

    @abstractmethod
    def discover(
        self, config: dict[str, Any]
    ) -> Iterator[DiscoveredAssetDTO | DiscoveryErrorDTO]:
        """Yield discovered assets or per-item errors without halting the scan."""