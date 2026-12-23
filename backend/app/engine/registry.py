from app.engine.connectors.base import BaseSourceConnector
from app.engine.connectors.local_fs import LocalFilesystemConnector


class ConnectorRegistry:
    """Central registry for source connectors across all phases."""

    def __init__(self) -> None:
        self._connectors: dict[str, BaseSourceConnector] = {}
        self.register(LocalFilesystemConnector())

    def register(self, connector: BaseSourceConnector) -> None:
        self._connectors[connector.source_type] = connector

    def get(self, source_type: str) -> BaseSourceConnector | None:
        return self._connectors.get(source_type)

    def supported_types(self) -> list[str]:
        return sorted(self._connectors.keys())


connector_registry = ConnectorRegistry()