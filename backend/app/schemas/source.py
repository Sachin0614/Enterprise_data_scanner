from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


class SourceValidateRequest(BaseModel):
    source_type: Literal["local_folder"] = "local_folder"
    root_path: str = Field(..., min_length=1, description="Absolute path to a local Windows folder")


class SourceValidationResponse(BaseModel):
    is_valid: bool
    normalized_location: str
    message: str


class SourceCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    source_type: Literal["local_folder"] = "local_folder"
    root_path: str = Field(..., min_length=1)
    ignore_patterns: list[str] | None = None
    max_depth: int | None = Field(default=None, ge=1)
    max_file_size_bytes: int | None = Field(default=None, ge=1)


class SourceRulesUpdateRequest(BaseModel):
    ignore_patterns: list[str] = Field(default_factory=list)
    max_depth: int | None = Field(default=None, ge=1)
    max_file_size_bytes: int | None = Field(default=None, ge=1)


class SourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    source_type: str
    normalized_location: str
    config_json: dict[str, Any]
    ignore_patterns_json: list[str] = Field(default_factory=list)
    max_depth: int | None = None
    max_file_size_bytes: int | None = None
    status: str
    asset_count: int = 0
    last_scanned_at: datetime | None
    created_at: datetime
    updated_at: datetime