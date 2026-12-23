"""Phase 2 schema: noise controls, content hashing, triage, and recovery manifests.

Revision ID: 0002_phase2_schema
Revises: 0001_initial_schema
Create Date: 2026-12-23
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_phase2_schema"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("data_sources", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "ignore_patterns_json",
                sa.Text(),
                nullable=False,
                server_default='["node_modules",".venv","venv",".git","__pycache__","dist","build"]',
            )
        )
        batch_op.add_column(sa.Column("max_depth", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("max_file_size_bytes", sa.BigInteger(), nullable=True))

    with op.batch_alter_table("assets", schema=None) as batch_op:
        batch_op.add_column(sa.Column("content_sha256", sa.String(length=64), nullable=True))
        batch_op.add_column(
            sa.Column(
                "triage_status",
                sa.String(length=32),
                nullable=False,
                server_default="healthy",
            )
        )
        batch_op.add_column(sa.Column("triage_reason", sa.Text(), nullable=True))

    op.create_index("ix_assets_content_sha256", "assets", ["content_sha256"], unique=False)
    op.create_index("ix_assets_triage_status", "assets", ["triage_status"], unique=False)

    op.create_table(
        "recovery_manifest_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "source_id",
            sa.String(length=36),
            sa.ForeignKey("data_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "asset_id",
            sa.String(length=36),
            sa.ForeignKey("assets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("action_type", sa.String(length=32), nullable=False),
        sa.Column("target_path", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="planned"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_recovery_manifest_items_source_status",
        "recovery_manifest_items",
        ["source_id", "status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_recovery_manifest_items_source_status", table_name="recovery_manifest_items")
    op.drop_table("recovery_manifest_items")

    op.drop_index("ix_assets_triage_status", table_name="assets")
    op.drop_index("ix_assets_content_sha256", table_name="assets")

    with op.batch_alter_table("assets", schema=None) as batch_op:
        batch_op.drop_column("triage_reason")
        batch_op.drop_column("triage_status")
        batch_op.drop_column("content_sha256")

    with op.batch_alter_table("data_sources", schema=None) as batch_op:
        batch_op.drop_column("max_file_size_bytes")
        batch_op.drop_column("max_depth")
        batch_op.drop_column("ignore_patterns_json")