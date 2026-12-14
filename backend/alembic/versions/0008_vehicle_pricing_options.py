"""add vehicle_type, engine_cc, custom_rate_paise_per_km, and vehicle_options

Revision ID: 0008_vehicle_pricing_options
Revises: 0007_phone_auth_otp
Create Date: 2026-12-13
"""

import sqlalchemy as sa

from alembic import op

revision = "0008_vehicle_pricing_options"
down_revision = "0007_phone_auth_otp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "vehicles",
        sa.Column("vehicle_type", sa.String(length=24), nullable=False, server_default="car"),
    )
    op.add_column("vehicles", sa.Column("engine_cc", sa.Integer(), nullable=True))
    op.add_column(
        "driver_commutes",
        sa.Column("custom_rate_paise_per_km", sa.Integer(), nullable=True),
    )
    op.add_column(
        "driver_commutes",
        sa.Column("vehicle_options", sa.JSON(), nullable=False, server_default="[]"),
    )


def downgrade() -> None:
    op.drop_column("driver_commutes", "vehicle_options")
    op.drop_column("driver_commutes", "custom_rate_paise_per_km")
    op.drop_column("vehicles", "engine_cc")
    op.drop_column("vehicles", "vehicle_type")
