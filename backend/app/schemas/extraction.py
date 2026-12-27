from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ExtractionRunRequest(BaseModel):
    force_reextract: bool = False
    max_files: int | None = Field(default=None, ge=1, le=5000)


class ExtractionRunResponse(BaseModel):
    source_id: str
    processed_count: int
    extracted_count: int
    skipped_count: int
    failed_count: int


class AssetExtractionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    asset_id: str
    source_id: str
    status: str
    extractor_name: str
    content_preview: str | None = None
    char_count: int
    word_count: int
    page_count: int | None = None
    tabular_summary_json: dict[str, Any] | None = None
    error_message: str | None = None
    extracted_fingerprint: str
    extracted_at: datetime
    updated_at: datetime


class ContentSearchHitResponse(BaseModel):
    asset_id: str
    source_id: str
    source_name: str
    name: str
    relative_path: str
    canonical_path: str
    category: str
    extension: str
    triage_status: str
    snippet: str
    rank: float
    char_count: int
    word_count: int
    extracted_at: datetime | None = None