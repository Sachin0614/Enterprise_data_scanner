"""Phase 6 schema: network source probe fields and webhook integrations.

Revision ID: 0005_phase6_schema
Revises: 0004_phase4_5_schema
Create Date: 2026-12-27
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0005_phase6_schema"
down_revision: str | None = "0004_phase4_5_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "data_sources",
        sa.Column(
            "probe_timeout_seconds",
            sa.Integer(),
            nullable=False,
            server_default="5",
        ),
    )
    op.add_column(
        "data_sources",
        sa.Column("last_probe_status", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "data_sources",
        sa.Column("last_probe_latency_ms", sa.Integer(), nullable=True),
    )
    op.add_column(
        "data_sources",
        sa.Column("last_probed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "data_sources",
        sa.Column("last_probe_error", sa.Text(), nullable=True),
    )

    op.create_table(
        "webhook_endpoints",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("target_url", sa.Text(), nullable=False),
        sa.Column("events_json", sa.JSON(), nullable=False),
        sa.Column("secret_header", sa.String(length=128), nullable=True),
        sa.Column("secret_token", sa.String(length=256), nullable=True),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("last_status_code", sa.Integer(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("last_triggered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name", name="uq_webhook_endpoints_name"),
    )
    op.create_index(
        "ix_webhook_endpoints_active",
        "webhook_endpoints",
        ["is_active"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_webhook_endpoints_active", table_name="webhook_endpoints")
    op.drop_table("webhook_endpoints")

    with op.batch_alter_table("data_sources") as batch_op:
        batch_op.drop_column("last_probe_error")
        batch_op.drop_column("last_probed_at")
        batch_op.drop_column("last_probe_latency_ms")
        batch_op.drop_column("last_probe_status")
        batch_op.drop_column("probe_timeout_seconds")