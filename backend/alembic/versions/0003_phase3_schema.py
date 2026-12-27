"""Phase 3 schema: asset extractions, FTS5 content index, and recovery audit logs.

Revision ID: 0003_phase3_schema
Revises: 0002_phase2_schema
Create Date: 2026-12-26
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0003_phase3_schema"
down_revision: str | None = "0002_phase2_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "asset_extractions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("asset_id", sa.String(length=36), nullable=False),
        sa.Column("source_id", sa.String(length=36), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("extractor_name", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("content_text", sa.Text(), nullable=True),
        sa.Column("content_preview", sa.Text(), nullable=True),
        sa.Column("char_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("word_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column("tabular_summary_json", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("extracted_fingerprint", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("extracted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("asset_id", name="uq_asset_extractions_asset_id"),
    )
    op.create_index(
        "ix_asset_extractions_source_status",
        "asset_extractions",
        ["source_id", "status"],
        unique=False,
    )

    op.create_table(
        "recovery_audit_logs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("manifest_item_id", sa.String(length=36), nullable=True),
        sa.Column("source_id", sa.String(length=36), nullable=False),
        sa.Column("asset_id", sa.String(length=36), nullable=True),
        sa.Column("action_type", sa.String(length=32), nullable=False),
        sa.Column("dry_run", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("source_path", sa.Text(), nullable=False),
        sa.Column("target_path", sa.Text(), nullable=False),
        sa.Column("expected_sha256", sa.String(length=64), nullable=True),
        sa.Column("actual_sha256", sa.String(length=64), nullable=True),
        sa.Column("hash_verified", sa.Boolean(), nullable=True),
        sa.Column("bytes_transferred", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["manifest_item_id"], ["recovery_manifest_items.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_recovery_audit_logs_source_executed",
        "recovery_audit_logs",
        ["source_id", "executed_at"],
        unique=False,
    )
    op.create_index(
        "ix_recovery_audit_logs_manifest_item",
        "recovery_audit_logs",
        ["manifest_item_id"],
        unique=False,
    )

    op.execute(
        sa.text(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS asset_fts USING fts5(
                asset_id UNINDEXED,
                source_id UNINDEXED,
                name,
                relative_path,
                content_text,
                tokenize='unicode61'
            )
            """
        )
    )
    op.execute(
        sa.text(
            """
            CREATE TRIGGER IF NOT EXISTS trg_assets_delete_fts
            AFTER DELETE ON assets
            BEGIN
                DELETE FROM asset_fts WHERE asset_id = OLD.id;
            END
            """
        )
    )


def downgrade() -> None:
    op.execute(sa.text("DROP TRIGGER IF EXISTS trg_assets_delete_fts"))
    op.execute(sa.text("DROP TABLE IF EXISTS asset_fts"))
    op.drop_index("ix_recovery_audit_logs_manifest_item", table_name="recovery_audit_logs")
    op.drop_index("ix_recovery_audit_logs_source_executed", table_name="recovery_audit_logs")
    op.drop_table("recovery_audit_logs")
    op.drop_index("ix_asset_extractions_source_status", table_name="asset_extractions")
    op.drop_table("asset_extractions")