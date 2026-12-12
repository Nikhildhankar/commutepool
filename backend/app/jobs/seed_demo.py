"""Idempotent labelled demo data seed for the Raipur / Bhilai pilot."""

import asyncio
from datetime import UTC, datetime, time

from sqlalchemy import select

from app.core.db import async_session_factory
from app.core.security import hash_password
from app.models.auth import Community, CommunityDomain, User, Vehicle
from app.models.commute import DriverCommute, RiderRequest
from app.routing import FakeRoutingProvider
from app.services.ride_gen import generate_rides_for_commute, today_local


async def seed_demo() -> None:
    async with async_session_factory() as db:
        comm_name = "[DEMO] Bhilai-Raipur Campus"
        comm = await db.scalar(select(Community).where(Community.name == comm_name))
        if comm is None:
            comm = Community(name=comm_name, timezone="Asia/Kolkata")
            db.add(comm)
            await db.flush()
            db.add(CommunityDomain(community_id=comm.id, domain="campus.edu.in"))

        now = datetime.now(UTC)
        driver = await db.scalar(select(User).where(User.email == "karan.demo@campus.edu.in"))
        if driver is None:
            driver = User(
                community_id=comm.id,
                email="karan.demo@campus.edu.in",
                password_hash=hash_password("demo-pass-123"),
                name="Karan Verma [DEMO]",
                phone="9800000001",
                verified_at=now,
            )
            db.add(driver)
            await db.flush()
            db.add(
                Vehicle(
                    user_id=driver.id,
                    make="Maruti Swift",
                    colour="White",
                    plate="CG 07 AB 1234",
                    seats=4,
                )
            )

        rider = await db.scalar(select(User).where(User.email == "meera.demo@campus.edu.in"))
        if rider is None:
            rider = User(
                community_id=comm.id,
                email="meera.demo@campus.edu.in",
                password_hash=hash_password("demo-pass-123"),
                name="Meera Sharma [DEMO]",
                phone="9800000002",
                verified_at=now,
            )
            db.add(rider)
            await db.flush()

        existing_commute = await db.scalar(
            select(DriverCommute).where(DriverCommute.user_id == driver.id)
        )
        if existing_commute is None:
            routing = FakeRoutingProvider()
            route_res = await routing.route([(21.2497, 81.6050), (21.1938, 81.3509)])
            c = DriverCommute(
                user_id=driver.id,
                community_id=comm.id,
                origin_lat=21.2497,
                origin_lng=81.6050,
                dest_lat=21.1938,
                dest_lng=81.3509,
                origin_label="[DEMO] NIT Raipur",
                dest_label="[DEMO] Sector 6, Bhilai",
                depart_local_time=time(8, 30),
                window_min=10,
                days_mask=31,
                seats=2,
                max_detour_min=10,
                start_date=today_local(),
                route_coords=[[p[0], p[1]] for p in route_res.geometry],
                route_duration_s=route_res.duration_s,
                route_distance_m=route_res.distance_m,
            )
            db.add(c)
            await db.flush()
            await generate_rides_for_commute(db, c)

        existing_req = await db.scalar(
            select(RiderRequest).where(RiderRequest.user_id == rider.id)
        )
        if existing_req is None:
            db.add(
                RiderRequest(
                    user_id=rider.id,
                    community_id=comm.id,
                    pickup_lat=21.2408,
                    pickup_lng=81.6626,
                    dropoff_lat=21.1938,
                    dropoff_lng=81.3509,
                    pickup_label="[DEMO] Telibandha, Raipur",
                    dropoff_label="[DEMO] Sector 6, Bhilai",
                    window_start_local=time(8, 30),
                    window_min=20,
                    days_mask=31,
                    max_walk_m=1200,
                    start_date=today_local(),
                )
            )

        await db.commit()


if __name__ == "__main__":
    asyncio.run(seed_demo())
