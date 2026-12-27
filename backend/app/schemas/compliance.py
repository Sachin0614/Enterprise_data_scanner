from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


SeverityLevel = Literal["low", "medium", "high", "critical"]
FindingStatus = Literal["open", "acknowledged", "false_positive", "remediated"]
RuleType = Literal["keyword", "regex"]


class PolicyRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    rule_type: RuleType = "keyword"
    pattern: str = Field(..., min_length=1, max_length=1000)
    finding_type: str = Field(default="custom_policy", min_length=2, max_length=64)
    severity: SeverityLevel = "medium"
    auto_triage_status: str | None = Field(default=None, max_length=32)
    is_active: bool = True
    description: str | None = None


class PolicyRuleUpdate(BaseModel):
    pattern: str | None = Field(default=None, min_length=1, max_length=1000)
    finding_type: str | None = Field(default=None, min_length=2, max_length=64)
    severity: SeverityLevel | None = None
    auto_triage_status: str | None = None
    is_active: bool | None = None
    description: str | None = None


class PolicyRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    rule_type: str
    pattern: str
    finding_type: str
    severity: str
    auto_triage_status: str | None = None
    is_active: bool
    description: str | None = None
    created_at: datetime
    updated_at: datetime


class PiiScanRequest(BaseModel):
    auto_extract_missing: bool = True
    auto_flag_high_risk: bool = True
    max_files: int | None = Field(default=None, ge=1, le=5000)


class PiiScanResponse(BaseModel):
    source_id: str
    assets_scanned: int
    findings_created: int
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    assets_flagged: int


class SensitiveFindingResponse(BaseModel):
    id: str
    asset_id: str
    asset_name: str
    relative_path: str
    canonical_path: str
    source_id: str
    source_name: str
    rule_id: str | None = None
    finding_type: str
    severity: str
    detector_name: str
    match_count: int
    masked_snippet: str
    status: str
    detected_at: datetime
    updated_at: datetime


class SensitiveFindingPageResponse(BaseModel):
    items: list[SensitiveFindingResponse]
    total: int
    page: int
    page_size: int


class SensitiveFindingStatusUpdate(BaseModel):
    status: FindingStatus


class QueueQuarantineRequest(BaseModel):
    quarantine_root: str = Field(..., min_length=1)
    notes: str | None = None


class QueueQuarantineResponse(BaseModel):
    manifest_item_id: str
    asset_id: str
    target_path: str
    status: str


class AssetRiskSummary(BaseModel):
    asset_id: str
    source_id: str
    source_name: str
    name: str
    relative_path: str
    triage_status: str
    risk_score: int
    risk_tier: str
    open_findings: int
    critical_findings: int
    high_findings: int


class SourceRiskSummary(BaseModel):
    source_id: str
    source_name: str
    total_assets: int
    extracted_assets: int
    open_findings: int
    critical_findings: int
    high_findings: int
    risk_score: int
    risk_tier: str


class ExecutiveRiskDashboardResponse(BaseModel):
    overall_risk_score: int
    overall_risk_tier: str
    total_sources: int
    total_assets: int
    extracted_assets: int
    total_open_findings: int
    severity_counts: dict[str, int]
    finding_type_counts: dict[str, int]
    sources: list[SourceRiskSummary]
    top_risky_assets: list[AssetRiskSummary]