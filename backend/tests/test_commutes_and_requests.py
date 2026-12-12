from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.auth import Community, User, Vehicle
from app.models.commute import Ride
from app.routing import FakeRoutingProvider
from app.services.commutes import get_routing_provider
from app.services.ride_gen import extend_all_active_commutes, today_local


@pytest_asyncio.fixture
async def commute_env() -> AsyncIterator[
    tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider]
]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    now = datetime.now(UTC)
    async with session_factory() as s:
        c1 = Community(name="Campus A", timezone="Asia/Kolkata")
        c2 = Community(name="Campus B", timezone="Asia/Kolkata")
        s.add_all([c1, c2])
        await s.flush()

        driver = User(
            community_id=c1.id,
            email="karan@campusa.edu",
            password_hash=hash_password("strongpass1"),
            name="Karan",
            verified_at=now,
        )
        rider = User(
            community_id=c1.id,
            email="meera@campusa.edu",
            password_hash=hash_password("strongpass1"),
            name="Meera",
            verified_at=now,
        )
        other_comm = User(
            community_id=c2.id,
            email="raj@campusb.edu",
            password_hash=hash_password("strongpass1"),
            name="Raj",
            verified_at=now,
        )
        s.add_all([driver, rider, other_comm])
        await s.flush()
        s.add(Vehicle(user_id=driver.id, make="Swift", colour="White", plate="CG07AB1234", seats=4))
        await s.commit()

        tokens = {
            "driver": create_access_token(driver.id, c1.id),
            "rider": create_access_token(rider.id, c1.id),
            "other": create_access_token(other_comm.id, c2.id),
        }

    fake_routing = FakeRoutingProvider()

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_routing_provider] = lambda: fake_routing

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, session_factory, tokens, fake_routing
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.mark.asyncio
async def test_create_commute_generates_60_day_rides_and_checks_vehicle(
    commute_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider],
) -> None:
    client, session_factory, tokens, _ = commute_env
    today = today_local()

    # Rider without vehicle cannot post commute
    no_veh = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "origin_lat": 21.2514,
            "origin_lng": 81.6296,
            "dest_lat": 21.1938,
            "dest_lng": 81.3509,
            "origin_label": "Raipur",
            "dest_label": "Bhilai",
            "depart_local_time": "08:30:00",
            "window_min": 10,
            "days_mask": 31,  # Mon-Fri
            "seats": 2,
            "max_detour_min": 10,
            "start_date": str(today),
        },
    )
    assert no_veh.status_code == 400

    # Driver with 4-seat vehicle cannot offer 4 seats (max is vehicle.seats - 1 = 3)
    too_many = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={
            "origin_lat": 21.2514,
            "origin_lng": 81.6296,
            "dest_lat": 21.1938,
            "dest_lng": 81.3509,
            "origin_label": "Raipur",
            "dest_label": "Bhilai",
            "depart_local_time": "08:30:00",
            "window_min": 10,
            "days_mask": 31,
            "seats": 4,
            "max_detour_min": 10,
            "start_date": str(today),
        },
    )
    assert too_many.status_code == 400

    # Valid commute stores route and generates rides for next 60 days
    ok = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={
            "origin_lat": 21.2514,
            "origin_lng": 81.6296,
            "dest_lat": 21.1938,
            "dest_lng": 81.3509,
            "origin_label": "Raipur",
            "dest_label": "Bhilai",
            "depart_local_time": "08:30:00",
            "window_min": 10,
            "days_mask": 31,
            "seats": 2,
            "max_detour_min": 10,
            "start_date": str(today),
        },
    )
    assert ok.status_code == 201
    commute_id = ok.json()["id"]
    assert ok.json()["route_distance_m"] > 1000

    async with session_factory() as s:
        rides = (await s.scalars(select(Ride).where(Ride.commute_id == commute_id))).all()
        assert len(rides) >= 40
        assert all(r.ride_date <= today + timedelta(days=60) for r in rides)

        # Idempotent re-run creates 0 duplicates
        added = await extend_all_active_commutes(s, today=today)
        assert added == 0


@pytest.mark.asyncio
async def test_commute_routing_errors_and_isolation(
    commute_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider],
) -> None:
    client, _, tokens, routing = commute_env
    today = today_local()
    payload = {
        "origin_lat": 21.2514,
        "origin_lng": 81.6296,
        "dest_lat": 21.1938,
        "dest_lng": 81.3509,
        "origin_label": "Raipur",
        "dest_label": "Bhilai",
        "depart_local_time": "08:30:00",
        "window_min": 10,
        "days_mask": 31,
        "seats": 2,
        "max_detour_min": 10,
        "start_date": str(today),
    }

    routing.unroutable = True
    r_unroutable = await client.post(
        "/commutes", headers={"Authorization": f"Bearer {tokens['driver']}"}, json=payload
    )
    assert r_unroutable.status_code == 400

    routing.unroutable = False
    routing.fail_unavailable = True
    r_down = await client.post(
        "/commutes", headers={"Authorization": f"Bearer {tokens['driver']}"}, json=payload
    )
    assert r_down.status_code == 503

    routing.fail_unavailable = False
    created = await client.post(
        "/commutes", headers={"Authorization": f"Bearer {tokens['driver']}"}, json=payload
    )
    cid = created.json()["id"]

    # Other user / other community receives 404
    r_other = await client.get(
        f"/commutes/{cid}", headers={"Authorization": f"Bearer {tokens['other']}"}
    )
    assert r_other.status_code == 404


@pytest.mark.asyncio
async def test_rider_request_validation_and_crud(
    commute_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider],
) -> None:
    client, _, tokens, _ = commute_env
    today = today_local()

    # < 500m separation rejected
    too_close = await client.post(
        "/requests",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "pickup_lat": 21.2514,
            "pickup_lng": 81.6296,
            "dropoff_lat": 21.2516,
            "dropoff_lng": 81.6298,
            "pickup_label": "A",
            "dropoff_label": "B",
            "window_start_local": "08:30:00",
            "window_min": 10,
            "days_mask": 31,
            "max_walk_m": 800,
            "start_date": str(today),
        },
    )
    assert too_close.status_code == 422

    ok = await client.post(
        "/requests",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "pickup_lat": 21.2514,
            "pickup_lng": 81.6296,
            "dropoff_lat": 21.1938,
            "dropoff_lng": 81.3509,
            "pickup_label": "Sector 6",
            "dropoff_label": "Campus Gate",
            "window_start_local": "08:30:00",
            "window_min": 10,
            "days_mask": 31,
            "max_walk_m": 800,
            "start_date": str(today),
        },
    )
    assert ok.status_code == 201
    rid = ok.json()["id"]

    other = await client.get(
        f"/requests/{rid}", headers={"Authorization": f"Bearer {tokens['other']}"}
    )
    assert other.status_code == 404


@pytest.mark.asyncio
async def test_preview_route_and_round_trip_loop(
    commute_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider],
) -> None:
    client, _, tokens, _ = commute_env
    today = today_local()

    prev = await client.post(
        "/commutes/preview-route",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={
            "origin_lat": 21.2514,
            "origin_lng": 81.6296,
            "dest_lat": 21.1938,
            "dest_lng": 81.3509,
        },
    )
    assert prev.status_code == 200
    assert prev.json()["distance_m"] > 1000
    assert len(prev.json()["geometry"]) >= 2

    # Round-trip loop creates both outbound and return commutes
    loop_res = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={
            "origin_lat": 21.2514,
            "origin_lng": 81.6296,
            "dest_lat": 21.1938,
            "dest_lng": 81.3509,
            "origin_label": "Raipur",
            "dest_label": "Bhilai",
            "depart_local_time": "08:30:00",
            "return_depart_local_time": "18:00:00",
            "window_min": 10,
            "days_mask": 31,
            "seats": 2,
            "max_detour_min": 10,
            "start_date": str(today),
        },
    )
    assert loop_res.status_code == 201
    listed = await client.get(
        "/commutes", headers={"Authorization": f"Bearer {tokens['driver']}"}
    )
    assert len(listed.json()) == 2
