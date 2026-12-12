"""add route category (college, office, general) to commutes and requests

Revision ID: 0006_route_category
Revises: 0005_safety_notifications_outbox
Create Date: 2026-12-12
"""

import sqlalchemy as sa

from alembic import op

revision = "0006_route_category"
down_revision = "0005_safety_notifications_outbox"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "driver_commutes",
        sa.Column("category", sa.String(length=24), nullable=False, server_default="general"),
    )
    op.add_column(
        "rider_requests",
        sa.Column("category", sa.String(length=24), nullable=False, server_default="general"),
    )


def downgrade() -> None:
    op.drop_column("rider_requests", "category")
    op.drop_column("driver_commutes", "category")
