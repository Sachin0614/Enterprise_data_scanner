"""Initial Phase 1 schema for sources, scan runs, assets, and scan errors.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-20 00:00:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "data_sources",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("source_type", sa.String(length=50), nullable=False),
        sa.Column("normalized_location", sa.Text(), nullable=False),
        sa.Column("config_json", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("last_scanned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "source_type",
            "normalized_location",
            name="uq_data_sources_type_location",
        ),
    )
    op.create_index("ix_data_sources_source_type", "data_sources", ["source_type"])

    op.create_table(
        "scan_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("scan_type", sa.String(length=50), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("total_discovered", sa.Integer(), nullable=False),
        sa.Column("supported_count", sa.Integer(), nullable=False),
        sa.Column("unsupported_count", sa.Integer(), nullable=False),
        sa.Column("error_count", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_scan_runs_source_id", "scan_runs", ["source_id"])
    op.create_index("ix_scan_runs_status", "scan_runs", ["status"])

    op.create_table(
        "assets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "last_scan_run_id",
            sa.String(length=36),
            sa.ForeignKey("scan_runs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("asset_type", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=512), nullable=False),
        sa.Column("canonical_path", sa.Text(), nullable=False),
        sa.Column("relative_path", sa.Text(), nullable=False),
        sa.Column("extension", sa.String(length=32), nullable=False),
        sa.Column("mime_type", sa.String(length=128), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("is_supported", sa.Boolean(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("source_created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source_modified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("discovery_status", sa.String(length=50), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("discovered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_id", "canonical_path", name="uq_assets_source_canonical_path"),
    )
    op.create_index("ix_assets_source_id", "assets", ["source_id"])
    op.create_index("ix_assets_category_supported", "assets", ["category", "is_supported"])
    op.create_index("ix_assets_name", "assets", ["name"])
    op.create_index("ix_assets_source_modified_at", "assets", ["source_modified_at"])

    op.create_table(
        "scan_errors",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "scan_run_id",
            sa.String(length=36),
            sa.ForeignKey("scan_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("target_path", sa.Text(), nullable=False),
        sa.Column("error_stage", sa.String(length=50), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_scan_errors_scan_run_id", "scan_errors", ["scan_run_id"])
    op.create_index("ix_scan_errors_source_id", "scan_errors", ["source_id"])


def downgrade() -> None:
    op.drop_table("scan_errors")
    op.drop_table("assets")
    op.drop_table("scan_runs")
    op.drop_table("data_sources")