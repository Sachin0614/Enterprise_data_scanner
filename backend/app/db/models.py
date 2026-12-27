import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utcnow


DEFAULT_IGNORE_PATTERNS: list[str] = [
    "node_modules",
    ".venv",
    "venv",
    ".git",
    "__pycache__",
    "dist",
    "build",
]


def new_uuid() -> str:
    return str(uuid.uuid4())


class DataSource(Base):
    __tablename__ = "data_sources"
    __table_args__ = (
        UniqueConstraint(
            "source_type",
            "normalized_location",
            name="uq_data_sources_type_location",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_type: Mapped[str] = mapped_column(
        String(50), nullable=False, default="local_folder", index=True
    )
    normalized_location: Mapped[str] = mapped_column(Text, nullable=False)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    ignore_patterns_json: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=lambda: list(DEFAULT_IGNORE_PATTERNS)
    )
    max_depth: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_file_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    probe_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    last_probe_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_probe_latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_probed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_probe_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(50), nullable=False, default="active")
    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    scan_runs: Mapped[list["ScanRun"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )
    assets: Mapped[list["Asset"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )
    recovery_manifest_items: Mapped[list["RecoveryManifestItem"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )
    extractions: Mapped[list["AssetExtraction"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )
    recovery_audit_logs: Mapped[list["RecoveryAuditLog"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )
    sensitive_findings: Mapped[list["SensitiveFinding"]] = relationship(
        back_populates="source", cascade="all, delete-orphan"
    )


class ScanRun(Base):
    __tablename__ = "scan_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scan_type: Mapped[str] = mapped_column(String(50), nullable=False, default="discovery")
    status: Mapped[str] = mapped_column(String(50), nullable=False, default="running", index=True)
    total_discovered: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    supported_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unsupported_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    source: Mapped["DataSource"] = relationship(back_populates="scan_runs")
    errors: Mapped[list["ScanError"]] = relationship(
        back_populates="scan_run", cascade="all, delete-orphan"
    )


class Asset(Base):
    __tablename__ = "assets"
    __table_args__ = (
        UniqueConstraint("source_id", "canonical_path", name="uq_assets_source_canonical_path"),
        Index("ix_assets_category_supported", "category", "is_supported"),
        Index("ix_assets_name", "name"),
        Index("ix_assets_source_modified_at", "source_modified_at"),
        Index("ix_assets_content_sha256", "content_sha256"),
        Index("ix_assets_triage_status", "triage_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    last_scan_run_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("scan_runs.id", ondelete="SET NULL"), nullable=True
    )
    asset_type: Mapped[str] = mapped_column(String(50), nullable=False, default="file")
    name: Mapped[str] = mapped_column(String(512), nullable=False)
    canonical_path: Mapped[str] = mapped_column(Text, nullable=False)
    relative_path: Mapped[str] = mapped_column(Text, nullable=False)
    extension: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    mime_type: Mapped[str] = mapped_column(
        String(128), nullable=False, default="application/octet-stream"
    )
    category: Mapped[str] = mapped_column(String(50), nullable=False, default="unknown")
    is_supported: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    source_created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    source_modified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    content_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    triage_status: Mapped[str] = mapped_column(String(32), nullable=False, default="healthy")
    triage_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    discovery_status: Mapped[str] = mapped_column(String(50), nullable=False, default="discovered")
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    source: Mapped["DataSource"] = relationship(back_populates="assets")
    recovery_manifest_items: Mapped[list["RecoveryManifestItem"]] = relationship(
        back_populates="asset", cascade="all, delete-orphan"
    )
    extraction: Mapped["AssetExtraction | None"] = relationship(
        back_populates="asset", uselist=False, cascade="all, delete-orphan"
    )
    sensitive_findings: Mapped[list["SensitiveFinding"]] = relationship(
        back_populates="asset", cascade="all, delete-orphan"
    )


class ScanError(Base):
    __tablename__ = "scan_errors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    scan_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("scan_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False, index=True
    )
    target_path: Mapped[str] = mapped_column(Text, nullable=False)
    error_stage: Mapped[str] = mapped_column(String(50), nullable=False, default="discovery")
    error_code: Mapped[str] = mapped_column(String(64), nullable=False)
    error_message: Mapped[str] = mapped_column(Text, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    scan_run: Mapped["ScanRun"] = relationship(back_populates="errors")


class RecoveryManifestItem(Base):
    __tablename__ = "recovery_manifest_items"
    __table_args__ = (
        Index("ix_recovery_manifest_items_source_status", "source_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False
    )
    asset_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_path: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="planned")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    source: Mapped["DataSource"] = relationship(back_populates="recovery_manifest_items")
    asset: Mapped["Asset"] = relationship(back_populates="recovery_manifest_items")


class AssetExtraction(Base):
    __tablename__ = "asset_extractions"
    __table_args__ = (
        UniqueConstraint("asset_id", name="uq_asset_extractions_asset_id"),
        Index("ix_asset_extractions_source_status", "source_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    asset_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False
    )
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    extractor_name: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    content_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_preview: Mapped[str | None] = mapped_column(Text, nullable=True)
    char_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    word_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tabular_summary_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    extracted_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    extracted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    source: Mapped["DataSource"] = relationship(back_populates="extractions")
    asset: Mapped["Asset"] = relationship(back_populates="extraction")


class RecoveryAuditLog(Base):
    __tablename__ = "recovery_audit_logs"
    __table_args__ = (
        Index("ix_recovery_audit_logs_source_executed", "source_id", "executed_at"),
        Index("ix_recovery_audit_logs_manifest_item", "manifest_item_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    manifest_item_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("recovery_manifest_items.id", ondelete="SET NULL"), nullable=True
    )
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False
    )
    asset_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("assets.id", ondelete="SET NULL"), nullable=True
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    dry_run: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    source_path: Mapped[str] = mapped_column(Text, nullable=False)
    target_path: Mapped[str] = mapped_column(Text, nullable=False)
    expected_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    actual_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    hash_verified: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    bytes_transferred: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    source: Mapped["DataSource"] = relationship(back_populates="recovery_audit_logs")


class PolicyRule(Base):
    __tablename__ = "policy_rules"
    __table_args__ = (
        UniqueConstraint("name", name="uq_policy_rules_name"),
        Index("ix_policy_rules_active", "is_active"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    rule_type: Mapped[str] = mapped_column(String(32), nullable=False, default="keyword")
    pattern: Mapped[str] = mapped_column(Text, nullable=False)
    finding_type: Mapped[str] = mapped_column(String(64), nullable=False, default="custom_policy")
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    auto_triage_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    findings: Mapped[list["SensitiveFinding"]] = relationship(back_populates="rule")


class SensitiveFinding(Base):
    __tablename__ = "sensitive_findings"
    __table_args__ = (
        Index("ix_sensitive_findings_source_severity", "source_id", "severity"),
        Index("ix_sensitive_findings_asset_status", "asset_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    asset_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False
    )
    source_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="CASCADE"), nullable=False
    )
    rule_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("policy_rules.id", ondelete="SET NULL"), nullable=True
    )
    finding_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    detector_name: Mapped[str] = mapped_column(String(64), nullable=False)
    match_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    masked_snippet: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    source: Mapped["DataSource"] = relationship(back_populates="sensitive_findings")
    asset: Mapped["Asset"] = relationship(back_populates="sensitive_findings")
    rule: Mapped["PolicyRule | None"] = relationship(back_populates="findings")


class BackgroundJob(Base):
    __tablename__ = "background_jobs"
    __table_args__ = (
        Index("ix_background_jobs_status_created", "status", "created_at"),
        Index("ix_background_jobs_source_type", "source_id", "job_type"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    job_type: Mapped[str] = mapped_column(String(64), nullable=False)
    source_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("data_sources.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    progress_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    result_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WebhookEndpoint(Base):
    __tablename__ = "webhook_endpoints"
    __table_args__ = (
        UniqueConstraint("name", name="uq_webhook_endpoints_name"),
        Index("ix_webhook_endpoints_active", "is_active"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    target_url: Mapped[str] = mapped_column(Text, nullable=False)
    events_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    secret_header: Mapped[str | None] = mapped_column(String(128), nullable=True)
    secret_token: Mapped[str | None] = mapped_column(String(256), nullable=True)
    timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_triggered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )