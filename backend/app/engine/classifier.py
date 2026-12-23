import mimetypes
from pathlib import Path

from app.engine.contracts import ClassificationResult, FileCategory

# Supported formats across Phases 2 & 3 (modern OpenXML, CSV, PDF)
SUPPORTED_EXTENSIONS: dict[str, tuple[FileCategory, str]] = {
    ".xlsx": (
        FileCategory.TABULAR,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ),
    ".xls": (FileCategory.TABULAR, "application/vnd.ms-excel"),
    ".csv": (FileCategory.TABULAR, "text/csv"),
    ".pdf": (FileCategory.DOCUMENT, "application/pdf"),
    ".docx": (
        FileCategory.DOCUMENT,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    ".pptx": (
        FileCategory.DOCUMENT,
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ),
}

# Explicitly tracked legacy binary formats (out of initial extraction scope)
LEGACY_UNSUPPORTED_EXTENSIONS: dict[str, str] = {
    ".doc": "application/msword",
    ".ppt": "application/vnd.ms-powerpoint",
}

ZIP_MAGIC_PREFIXES = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
OLE2_MAGIC_PREFIX = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
PDF_MAGIC_PREFIX = b"%PDF-"


class FileTypeClassifier:
    """Classifies files using extension rules and lightweight magic-byte verification."""

    def classify(
        self,
        file_name: str,
        os_file_path: str,
        size_bytes: int,
    ) -> ClassificationResult:
        extension = Path(file_name).suffix.lower()

        # Detect Office temporary lock files (e.g., ~$QuarterlyReport.xlsx)
        if file_name.startswith("~$"):
            return ClassificationResult(
                extension=extension,
                mime_type="application/octet-stream",
                category=FileCategory.UNSUPPORTED,
                is_supported=False,
                signature_match=None,
                signature_note="Temporary Office lock file skipped from extraction",
                is_temp_lock=True,
            )

        if extension in LEGACY_UNSUPPORTED_EXTENSIONS:
            return ClassificationResult(
                extension=extension,
                mime_type=LEGACY_UNSUPPORTED_EXTENSIONS[extension],
                category=FileCategory.UNSUPPORTED,
                is_supported=False,
                signature_match=None,
                signature_note="Legacy binary Office format outside initial scope",
                is_legacy_format=True,
            )

        if extension in SUPPORTED_EXTENSIONS:
            category, mime_type = SUPPORTED_EXTENSIONS[extension]
            signature_match, signature_note = self._verify_signature(
                extension=extension,
                os_file_path=os_file_path,
                size_bytes=size_bytes,
            )
            return ClassificationResult(
                extension=extension,
                mime_type=mime_type,
                category=category,
                is_supported=True,
                signature_match=signature_match,
                signature_note=signature_note,
            )

        guessed_mime, _ = mimetypes.guess_type(file_name)
        if extension:
            return ClassificationResult(
                extension=extension,
                mime_type=guessed_mime or "application/octet-stream",
                category=FileCategory.UNSUPPORTED,
                is_supported=False,
            )

        return ClassificationResult(
            extension="",
            mime_type=guessed_mime or "application/octet-stream",
            category=FileCategory.UNKNOWN,
            is_supported=False,
            signature_note="File has no extension",
        )

    def _verify_signature(
        self,
        extension: str,
        os_file_path: str,
        size_bytes: int,
    ) -> tuple[bool | None, str | None]:
        if size_bytes == 0:
            return False, "Empty file (0 bytes)"

        try:
            with open(os_file_path, "rb") as fh:
                header = fh.read(16)
        except OSError as exc:
            return None, f"Header unreadable during classification: {exc.__class__.__name__}"

        if extension == ".pdf":
            matched = header.startswith(PDF_MAGIC_PREFIX)
            return matched, None if matched else "Header does not start with %PDF- signature"

        if extension in {".xlsx", ".docx", ".pptx"}:
            matched = header.startswith(ZIP_MAGIC_PREFIXES)
            return matched, None if matched else "Header does not match OpenXML ZIP container"

        if extension == ".xls":
            matched = header.startswith(OLE2_MAGIC_PREFIX)
            return matched, None if matched else "Header does not match OLE2 Excel binary signature"

        if extension == ".csv":
            has_null_bytes = b"\x00" in header
            return (not has_null_bytes), (
                "Binary null bytes detected in CSV header" if has_null_bytes else None
            )

        return None, None