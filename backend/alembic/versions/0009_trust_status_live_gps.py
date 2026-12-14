"""add upi_id, trusted contact, booking trip_status, and ride_live_shares

Revision ID: 0009_trust_status_live_gps
Revises: 0008_vehicle_pricing_options
Create Date: 2026-12-14
"""

import sqlalchemy as sa

from alembic import op

revision = "0009_trust_status_live_gps"
down_revision = "0008_vehicle_pricing_options"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("upi_id", sa.String(length=80), nullable=True))
    op.add_column(
        "users", sa.Column("trusted_contact_name", sa.String(length=60), nullable=True)
    )
    op.add_column(
        "users", sa.Column("trusted_contact_phone", sa.String(length=32), nullable=True)
    )
    op.add_column(
        "bookings",
        sa.Column("trip_status", sa.String(length=24), nullable=False, server_default="scheduled"),
    )
    op.add_column(
        "bookings",
        sa.Column("trip_status_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "ride_live_shares",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "booking_id",
            sa.Integer(),
            sa.ForeignKey("bookings.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("share_token", sa.String(length=64), nullable=False, unique=True, index=True),
        sa.Column("last_lat", sa.Float(), nullable=True),
        sa.Column("last_lng", sa.Float(), nullable=True),
        sa.Column("last_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("stopped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ride_live_shares")
    op.drop_column("bookings", "trip_status_updated_at")
    op.drop_column("bookings", "trip_status")
    op.drop_column("users", "trusted_contact_phone")
    op.drop_column("users", "trusted_contact_name")
    op.drop_column("users", "upi_id")
