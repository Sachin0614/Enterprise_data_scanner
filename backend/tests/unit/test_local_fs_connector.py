import os
from pathlib import Path

from app.engine.connectors.local_fs import LocalFilesystemConnector
from app.engine.contracts import DiscoveredAssetDTO, DiscoveryErrorDTO


def test_recursive_discovery_finds_nested_and_empty_files(sample_folder: Path) -> None:
    connector = LocalFilesystemConnector()
    items = list(connector.discover({"root_path": str(sample_folder)}))

    assets = [item for item in items if isinstance(item, DiscoveredAssetDTO)]
    errors = [item for item in items if isinstance(item, DiscoveryErrorDTO)]

    assert len(errors) == 0
    assert len(assets) == 11

    by_name = {asset.name: asset for asset in assets}
    assert by_name["budget.xlsx"].is_supported is True
    assert by_name["empty.csv"].size_bytes == 0
    assert by_name["empty.csv"].metadata_json["is_empty"] is True
    assert by_name["~$budget.xlsx"].is_supported is False
    assert by_name["corrupt_or_renamed.pdf"].metadata_json["signature_match"] is False


def test_permission_error_isolated_without_crashing_scan(
    tmp_path: Path, monkeypatch
) -> None:
    root = tmp_path / "root"
    good_dir = root / "accessible"
    blocked_dir = root / "restricted"
    good_dir.mkdir(parents=True)
    blocked_dir.mkdir(parents=True)

    (good_dir / "ok.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    (blocked_dir / "secret.csv").write_text("x,y\n", encoding="utf-8")

    real_scandir = os.scandir

    def guarded_scandir(path):
        if os.path.normcase(str(path)).endswith(os.path.normcase(str(blocked_dir))):
            raise PermissionError("Access is denied")
        return real_scandir(path)

    monkeypatch.setattr(os, "scandir", guarded_scandir)

    connector = LocalFilesystemConnector()
    items = list(connector.discover({"root_path": str(root)}))

    assets = [item for item in items if isinstance(item, DiscoveredAssetDTO)]
    errors = [item for item in items if isinstance(item, DiscoveryErrorDTO)]

    assert len(assets) == 1
    assert assets[0].name == "ok.csv"
    assert len(errors) == 1
    assert errors[0].error_code == "PERMISSION_DENIED"


def test_circular_directory_loop_is_skipped_safely(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "loop_root"
    sub = root / "sub"
    sub.mkdir(parents=True)
    (root / "file.csv").write_text("col\nval\n", encoding="utf-8")

    # Simulate sub resolving back to root (like a circular junction/symlink)
    real_realpath = os.path.realpath

    def looping_realpath(path):
        if os.path.normcase(str(path)).endswith(os.path.normcase(str(sub))):
            return real_realpath(str(root))
        return real_realpath(path)

    monkeypatch.setattr(os.path, "realpath", looping_realpath)

    connector = LocalFilesystemConnector()
    items = list(connector.discover({"root_path": str(root)}))

    assets = [item for item in items if isinstance(item, DiscoveredAssetDTO)]
    errors = [item for item in items if isinstance(item, DiscoveryErrorDTO)]

    assert len(assets) == 1
    assert any(err.error_code == "SYMLINK_LOOP_SKIPPED" for err in errors)