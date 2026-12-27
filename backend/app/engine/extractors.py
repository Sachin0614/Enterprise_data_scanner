from dataclasses import dataclass
import csv
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from openpyxl import load_workbook
from pptx import Presentation
from pypdf import PdfReader

MAX_EXTRACTED_CHARS = 250_000
MAX_PREVIEW_CHARS = 600
MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB safety cap
MAX_TABULAR_SAMPLE_ROWS = 200
MAX_TABULAR_SCAN_ROWS = 50_000

PLAIN_TEXT_EXTENSIONS = {
    ".txt",
    ".md",
    ".json",
    ".xml",
    ".yaml",
    ".yml",
    ".log",
    ".ini",
    ".cfg",
}


@dataclass
class ExtractionResult:
    status: str  # extracted | skipped | failed
    extractor_name: str
    content_text: str | None = None
    content_preview: str | None = None
    char_count: int = 0
    word_count: int = 0
    page_count: int | None = None
    tabular_summary_json: dict[str, Any] | None = None
    error_message: str | None = None


def _normalize_ext(file_path: Path, extension: str | None) -> str:
    ext = (extension or file_path.suffix or "").strip().lower()
    if ext and not ext.startswith("."):
        ext = f".{ext}"
    return ext


def _finalize_text(
    text_parts: list[str],
    *,
    extractor_name: str,
    page_count: int | None = None,
    tabular_summary_json: dict[str, Any] | None = None,
) -> ExtractionResult:
    combined = "\n".join(part.strip() for part in text_parts if part and part.strip())
    if len(combined) > MAX_EXTRACTED_CHARS:
        combined = combined[:MAX_EXTRACTED_CHARS]
    preview = combined[:MAX_PREVIEW_CHARS] if combined else None
    word_count = len(combined.split()) if combined else 0
    return ExtractionResult(
        status="extracted",
        extractor_name=extractor_name,
        content_text=combined,
        content_preview=preview,
        char_count=len(combined),
        word_count=word_count,
        page_count=page_count,
        tabular_summary_json=tabular_summary_json,
    )


def _extract_pdf(path: Path) -> ExtractionResult:
    reader = PdfReader(str(path))
    if reader.is_encrypted:
        return ExtractionResult(
            status="failed",
            extractor_name="pypdf",
            error_message="PDF is password-protected / encrypted.",
        )

    parts: list[str] = []
    total_chars = 0
    page_count = len(reader.pages)
    for page in reader.pages:
        page_text = (page.extract_text() or "").strip()
        if page_text:
            parts.append(page_text)
            total_chars += len(page_text)
            if total_chars >= MAX_EXTRACTED_CHARS:
                break

    return _finalize_text(parts, extractor_name="pypdf", page_count=page_count)


def _extract_docx(path: Path) -> ExtractionResult:
    doc = DocxDocument(str(path))
    parts: list[str] = []
    total_chars = 0

    for para in doc.paragraphs:
        val = para.text.strip()
        if val:
            parts.append(val)
            total_chars += len(val)
            if total_chars >= MAX_EXTRACTED_CHARS:
                break

    if total_chars < MAX_EXTRACTED_CHARS:
        for table in doc.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    line = " | ".join(cells)
                    parts.append(line)
                    total_chars += len(line)
                    if total_chars >= MAX_EXTRACTED_CHARS:
                        break
            if total_chars >= MAX_EXTRACTED_CHARS:
                break

    return _finalize_text(parts, extractor_name="python-docx")


def _extract_pptx(path: Path) -> ExtractionResult:
    prs = Presentation(str(path))
    parts: list[str] = []
    total_chars = 0
    slide_count = len(prs.slides)

    for slide in prs.slides:
        for shape in slide.shapes:
            if shape.has_text_frame:
                txt = shape.text_frame.text.strip()
                if txt:
                    parts.append(txt)
                    total_chars += len(txt)
            if shape.has_table:
                for row in shape.table.rows:
                    cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if cells:
                        line = " | ".join(cells)
                        parts.append(line)
                        total_chars += len(line)
            if total_chars >= MAX_EXTRACTED_CHARS:
                break
        if total_chars >= MAX_EXTRACTED_CHARS:
            break

    return _finalize_text(parts, extractor_name="python-pptx", page_count=slide_count)


def _extract_xlsx(path: Path) -> ExtractionResult:
    wb = load_workbook(filename=str(path), read_only=True, data_only=True)
    parts: list[str] = []
    sheets_summary: list[dict[str, Any]] = []
    total_chars = 0
    total_rows = 0

    try:
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            headers: list[str] = []
            sheet_rows = 0
            truncated = False

            for idx, row in enumerate(ws.iter_rows(values_only=True)):
                if idx >= MAX_TABULAR_SCAN_ROWS:
                    truncated = True
                    break
                values = ["" if cell is None else str(cell).strip() for cell in row]
                if not any(values):
                    continue
                sheet_rows += 1
                if not headers:
                    headers = [v for v in values[:50]]
                if sheet_rows <= MAX_TABULAR_SAMPLE_ROWS and total_chars < MAX_EXTRACTED_CHARS:
                    line = " | ".join(v for v in values[:30] if v)
                    if line:
                        parts.append(f"[{sheet_name}] {line}")
                        total_chars += len(line)

            total_rows += sheet_rows
            sheets_summary.append(
                {
                    "sheet_name": sheet_name,
                    "row_count": sheet_rows,
                    "row_count_truncated": truncated,
                    "column_count": len(headers),
                    "headers": headers[:30],
                }
            )
    finally:
        wb.close()

    summary = {
        "format": "xlsx",
        "sheet_count": len(sheets_summary),
        "total_rows": total_rows,
        "sheets": sheets_summary,
    }
    return _finalize_text(
        parts,
        extractor_name="openpyxl",
        page_count=len(sheets_summary),
        tabular_summary_json=summary,
    )


def _extract_csv(path: Path, delimiter: str = ",") -> ExtractionResult:
    parts: list[str] = []
    headers: list[str] = []
    row_count = 0
    truncated = False
    total_chars = 0

    with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as handle:
        reader = csv.reader(handle, delimiter=delimiter)
        for idx, row in enumerate(reader):
            if idx >= MAX_TABULAR_SCAN_ROWS:
                truncated = True
                break
            values = [cell.strip() for cell in row]
            if not any(values):
                continue
            if not headers:
                headers = values[:50]
            else:
                row_count += 1
            if idx <= MAX_TABULAR_SAMPLE_ROWS and total_chars < MAX_EXTRACTED_CHARS:
                line = " | ".join(v for v in values[:30] if v)
                if line:
                    parts.append(line)
                    total_chars += len(line)

    summary = {
        "format": "tsv" if delimiter == "\t" else "csv",
        "row_count": row_count,
        "row_count_truncated": truncated,
        "column_count": len(headers),
        "headers": headers[:30],
    }
    return _finalize_text(
        parts,
        extractor_name="csv",
        tabular_summary_json=summary,
    )


def _extract_plain_text(path: Path) -> ExtractionResult:
    with path.open("r", encoding="utf-8-sig", errors="replace") as handle:
        content = handle.read(MAX_EXTRACTED_CHARS)
    return _finalize_text([content], extractor_name="plain_text")


def extract_file_content(file_path: str, extension: str | None = None) -> ExtractionResult:
    path = Path(file_path)
    ext = _normalize_ext(path, extension)

    if not path.exists() or not path.is_file():
        return ExtractionResult(
            status="failed",
            extractor_name="filesystem",
            error_message="Source file not found on disk.",
        )

    try:
        size_bytes = path.stat().st_size
    except OSError as exc:
        return ExtractionResult(
            status="failed",
            extractor_name="filesystem",
            error_message=f"Unable to read file metadata: {exc}",
        )

    if size_bytes == 0:
        return ExtractionResult(
            status="skipped",
            extractor_name="filesystem",
            error_message="Empty (0-byte) file skipped.",
        )

    if size_bytes > MAX_FILE_SIZE_BYTES:
        return ExtractionResult(
            status="skipped",
            extractor_name="filesystem",
            error_message=f"File exceeds {MAX_FILE_SIZE_BYTES // (1024 * 1024)} MB extraction cap.",
        )

    try:
        if ext == ".pdf":
            return _extract_pdf(path)
        if ext == ".docx":
            return _extract_docx(path)
        if ext == ".pptx":
            return _extract_pptx(path)
        if ext in {".xlsx", ".xlsm"}:
            return _extract_xlsx(path)
        if ext == ".csv":
            return _extract_csv(path, delimiter=",")
        if ext == ".tsv":
            return _extract_csv(path, delimiter="\t")
        if ext in PLAIN_TEXT_EXTENSIONS:
            return _extract_plain_text(path)

        return ExtractionResult(
            status="skipped",
            extractor_name="unsupported",
            error_message=f"No content extractor registered for extension '{ext or 'none'}'.",
        )
    except Exception as exc:
        return ExtractionResult(
            status="failed",
            extractor_name=ext.lstrip(".") or "extractor",
            error_message=str(exc),
        )