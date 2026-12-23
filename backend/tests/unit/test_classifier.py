from pathlib import Path

from app.engine.classifier import FileTypeClassifier
from app.engine.contracts import FileCategory


def test_supported_extensions_and_valid_signatures(tmp_path: Path) -> None:
    classifier = FileTypeClassifier()

    pdf_file = tmp_path / "invoice.pdf"
    pdf_file.write_bytes(b"%PDF-1.4\nbody")
    pdf_res = classifier.classify(pdf_file.name, str(pdf_file), pdf_file.stat().st_size)
    assert pdf_res.is_supported is True
    assert pdf_res.category == FileCategory.DOCUMENT
    assert pdf_res.signature_match is True

    xlsx_file = tmp_path / "ledger.xlsx"
    xlsx_file.write_bytes(b"PK\x03\x04zipdata")
    xlsx_res = classifier.classify(xlsx_file.name, str(xlsx_file), xlsx_file.stat().st_size)
    assert xlsx_res.is_supported is True
    assert xlsx_res.category == FileCategory.TABULAR
    assert xlsx_res.signature_match is True


def test_signature_mismatch_detected_gracefully(tmp_path: Path) -> None:
    classifier = FileTypeClassifier()

    fake_pdf = tmp_path / "fake.pdf"
    fake_pdf.write_text("plain text disguised as pdf", encoding="utf-8")
    res = classifier.classify(fake_pdf.name, str(fake_pdf), fake_pdf.stat().st_size)

    assert res.is_supported is True
    assert res.category == FileCategory.DOCUMENT
    assert res.signature_match is False
    assert res.signature_note is not None


def test_unsupported_temp_lock_legacy_and_empty_files(tmp_path: Path) -> None:
    classifier = FileTypeClassifier()

    lock_file = tmp_path / "~$draft.docx"
    lock_file.write_bytes(b"lock")
    lock_res = classifier.classify(lock_file.name, str(lock_file), lock_file.stat().st_size)
    assert lock_res.is_supported is False
    assert lock_res.is_temp_lock is True

    legacy_file = tmp_path / "old.doc"
    legacy_file.write_bytes(b"old binary")
    legacy_res = classifier.classify(legacy_file.name, str(legacy_file), legacy_file.stat().st_size)
    assert legacy_res.is_supported is False
    assert legacy_res.is_legacy_format is True

    empty_csv = tmp_path / "empty.csv"
    empty_csv.write_bytes(b"")
    empty_res = classifier.classify(empty_csv.name, str(empty_csv), 0)
    assert empty_res.is_supported is True
    assert empty_res.signature_match is False
    assert empty_res.signature_note == "Empty file (0 bytes)"