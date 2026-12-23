from collections.abc import Generator
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.db.session import create_db_engine, get_db
from app.main import create_app


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "test_scanner.db"
    engine = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def sample_folder(tmp_path: Path) -> Path:
    root = tmp_path / "enterprise_sample"
    nested = root / "finance" / "2026"
    nested.mkdir(parents=True)

    # Valid magic bytes for supported formats
    (root / "report.pdf").write_bytes(b"%PDF-1.7\nSample PDF content")
    (root / "sales.csv").write_text("id,amount\n1,100\n", encoding="utf-8")
    (nested / "budget.xlsx").write_bytes(b"PK\x03\x04fake-ooxml-zip-header")
    (nested / "proposal.docx").write_bytes(b"PK\x03\x04fake-docx-header")
    (nested / "deck.pptx").write_bytes(b"PK\x03\x04fake-pptx-header")

    # Mismatched magic bytes (plain text renamed as .pdf)
    (nested / "corrupt_or_renamed.pdf").write_text("Not actually a PDF", encoding="utf-8")

    # Unsupported, legacy, empty, and Office lock files
    (root / "legacy.doc").write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1legacy")
    (root / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    (root / "~$budget.xlsx").write_bytes(b"temp lock")
    (nested / "empty.csv").write_bytes(b"")
    (root / "README_NO_EXT").write_text("no extension file", encoding="utf-8")

    return root