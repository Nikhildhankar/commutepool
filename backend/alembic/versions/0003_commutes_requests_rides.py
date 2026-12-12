"""driver_commutes, rides, and rider_requests with PostGIS GiST indexes

Revision ID: 0003_commutes_requests_rides
Revises: 0002_auth_community_profile
Create Date: 2026-12-12
"""

import sqlalchemy as sa

from alembic import op

revision = "0003_commutes_requests_rides"
down_revision = "0002_auth_community_profile"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "driver_commutes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "community_id",
            sa.Integer(),
            sa.ForeignKey("communities.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("origin_lat", sa.Float(), nullable=False),
        sa.Column("origin_lng", sa.Float(), nullable=False),
        sa.Column("dest_lat", sa.Float(), nullable=False),
        sa.Column("dest_lng", sa.Float(), nullable=False),
        sa.Column("origin_label", sa.String(length=200), nullable=False),
        sa.Column("dest_label", sa.String(length=200), nullable=False),
        sa.Column("depart_local_time", sa.Time(), nullable=False),
        sa.Column("window_min", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("days_mask", sa.Integer(), nullable=False),
        sa.Column("seats", sa.Integer(), nullable=False),
        sa.Column("max_detour_min", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("smoking_ok", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("route_coords", sa.JSON(), nullable=False),
        sa.Column("route_duration_s", sa.Float(), nullable=False),
        sa.Column("route_distance_m", sa.Float(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("seats >= 1 AND seats <= 6", name="ck_driver_commutes_seats"),
    )
    op.create_index("ix_driver_commutes_user_id", "driver_commutes", ["user_id"])
    op.create_index("ix_driver_commutes_community_id", "driver_commutes", ["community_id"])
    op.execute(
        "ALTER TABLE driver_commutes "
        "ADD COLUMN origin_geom geography(POINT, 4326), "
        "ADD COLUMN dest_geom geography(POINT, 4326), "
        "ADD COLUMN route_geog geography(LINESTRING, 4326)"
    )
    op.execute(
        "CREATE INDEX ix_driver_commutes_route_geog "
        "ON driver_commutes USING GIST (route_geog)"
    )

    op.create_table(
        "rides",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "commute_id",
            sa.Integer(),
            sa.ForeignKey("driver_commutes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("ride_date", sa.Date(), nullable=False),
        sa.Column("seats_total", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="scheduled"),
        sa.UniqueConstraint("commute_id", "ride_date", name="uq_rides_commute_date"),
    )
    op.create_index("ix_rides_commute_id", "rides", ["commute_id"])
    op.create_index("ix_rides_ride_date", "rides", ["ride_date"])

    op.create_table(
        "rider_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "community_id",
            sa.Integer(),
            sa.ForeignKey("communities.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("pickup_lat", sa.Float(), nullable=False),
        sa.Column("pickup_lng", sa.Float(), nullable=False),
        sa.Column("dropoff_lat", sa.Float(), nullable=False),
        sa.Column("dropoff_lng", sa.Float(), nullable=False),
        sa.Column("pickup_label", sa.String(length=200), nullable=False),
        sa.Column("dropoff_label", sa.String(length=200), nullable=False),
        sa.Column("window_start_local", sa.Time(), nullable=False),
        sa.Column("window_min", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("days_mask", sa.Integer(), nullable=False),
        sa.Column("max_walk_m", sa.Integer(), nullable=False, server_default="800"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("notify_on_match", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("non_smoking_only", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rider_requests_user_id", "rider_requests", ["user_id"])
    op.create_index("ix_rider_requests_community_id", "rider_requests", ["community_id"])
    op.execute(
        "ALTER TABLE rider_requests "
        "ADD COLUMN pickup_geom geography(POINT, 4326), "
        "ADD COLUMN dropoff_geom geography(POINT, 4326)"
    )
    op.execute(
        "CREATE INDEX ix_rider_requests_pickup_geom "
        "ON rider_requests USING GIST (pickup_geom)"
    )
    op.execute(
        "CREATE INDEX ix_rider_requests_dropoff_geom "
        "ON rider_requests USING GIST (dropoff_geom)"
    )


def downgrade() -> None:
    op.drop_table("rider_requests")
    op.drop_table("rides")
    op.drop_table("driver_commutes")
