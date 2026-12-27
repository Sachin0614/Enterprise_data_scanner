"""Phase 4+5 schema: policy rules, sensitive findings, and background jobs.

Revision ID: 0004_phase4_5_schema
Revises: 0003_phase3_schema
Create Date: 2026-12-26
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0004_phase4_5_schema"
down_revision: str | None = "0003_phase3_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "policy_rules",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("rule_type", sa.String(length=32), nullable=False, server_default="keyword"),
        sa.Column("pattern", sa.Text(), nullable=False),
        sa.Column("finding_type", sa.String(length=64), nullable=False, server_default="custom_policy"),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="medium"),
        sa.Column("auto_triage_status", sa.String(length=32), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name", name="uq_policy_rules_name"),
    )
    op.create_index("ix_policy_rules_active", "policy_rules", ["is_active"], unique=False)

    op.create_table(
        "sensitive_findings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("asset_id", sa.String(length=36), nullable=False),
        sa.Column("source_id", sa.String(length=36), nullable=False),
        sa.Column("rule_id", sa.String(length=36), nullable=True),
        sa.Column("finding_type", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False),
        sa.Column("detector_name", sa.String(length=64), nullable=False),
        sa.Column("match_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("masked_snippet", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="open"),
        sa.Column("detected_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["rule_id"], ["policy_rules.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_sensitive_findings_source_severity",
        "sensitive_findings",
        ["source_id", "severity"],
        unique=False,
    )
    op.create_index(
        "ix_sensitive_findings_asset_status",
        "sensitive_findings",
        ["asset_id", "status"],
        unique=False,
    )

    op.create_table(
        "background_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("job_type", sa.String(length=64), nullable=False),
        sa.Column("source_id", sa.String(length=36), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="queued"),
        sa.Column("progress_pct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("payload_json", sa.JSON(), nullable=False),
        sa.Column("result_json", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_background_jobs_status_created",
        "background_jobs",
        ["status", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_background_jobs_source_type",
        "background_jobs",
        ["source_id", "job_type"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_background_jobs_source_type", table_name="background_jobs")
    op.drop_index("ix_background_jobs_status_created", table_name="background_jobs")
    op.drop_table("background_jobs")
    op.drop_index("ix_sensitive_findings_asset_status", table_name="sensitive_findings")
    op.drop_index("ix_sensitive_findings_source_severity", table_name="sensitive_findings")
    op.drop_table("sensitive_findings")
    op.drop_index("ix_policy_rules_active", table_name="policy_rules")
    op.drop_table("policy_rules")