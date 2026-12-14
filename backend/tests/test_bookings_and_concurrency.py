import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.auth import Community, User, Vehicle
from app.models.booking import AuditLog, Booking
from app.routing import FakeRoutingProvider
from app.services.commutes import get_routing_provider
from app.services.ride_gen import today_local


@pytest_asyncio.fixture
async def booking_env() -> AsyncIterator[
    tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str]]
]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    now = datetime.now(UTC)
    async with session_factory() as s:
        comm = Community(name="Bhilai Campus", timezone="Asia/Kolkata")
        s.add(comm)
        await s.flush()

        driver = User(
            community_id=comm.id,
            email="karan@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Karan",
            phone="+919876543210",
            verified_at=now,
        )
        r1 = User(
            community_id=comm.id,
            email="meera@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Meera",
            phone="+919876543211",
            verified_at=now,
        )
        r2 = User(
            community_id=comm.id,
            email="asha@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Asha",
            phone="+919876543212",
            verified_at=now,
        )
        s.add_all([driver, r1, r2])
        await s.flush()
        s.add(Vehicle(user_id=driver.id, make="Swift", colour="White", plate="CG07AB1234", seats=4))
        await s.commit()

        tokens = {
            "driver": create_access_token(driver.id, comm.id),
            "r1": create_access_token(r1.id, comm.id),
            "r2": create_access_token(r2.id, comm.id),
        }

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_routing_provider] = lambda: FakeRoutingProvider()

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, session_factory, tokens
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


async def _seed_commute_and_requests(
    client: httpx.AsyncClient,
    tokens: dict[str, str],
    seats: int = 1,
) -> tuple[int, int, int, list[int]]:
    today = today_local()
    c_res = await client.post(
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
            "days_mask": 127,
            "seats": seats,
            "max_detour_min": 15,
            "start_date": str(today),
        },
    )
    assert c_res.status_code == 201
    cid = c_res.json()["id"]

    req_ids: list[int] = []
    for key in ("r1", "r2"):
        r_res = await client.post(
            "/requests",
            headers={"Authorization": f"Bearer {tokens[key]}"},
            json={
                "pickup_lat": 21.2400,
                "pickup_lng": 81.5700,
                "dropoff_lat": 21.2050,
                "dropoff_lng": 81.4050,
                "pickup_label": "P",
                "dropoff_label": "D",
                "window_start_local": "08:40:00",
                "window_min": 20,
                "days_mask": 127,
                "max_walk_m": 1500,
                "start_date": str(today),
            },
        )
        assert r_res.status_code == 201
        req_ids.append(r_res.json()["id"])

    m_res = await client.get(
        f"/requests/{req_ids[0]}/matches",
        headers={"Authorization": f"Bearer {tokens['r1']}"},
    )
    assert m_res.status_code == 200
    ride_ids = [d["ride_id"] for d in m_res.json()["matches"][0]["available_dates"][:3]]
    return cid, req_ids[0], req_ids[1], ride_ids


@pytest.mark.asyncio
async def test_concurrent_accept_last_seat_never_overbooks(
    booking_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str]],
) -> None:
    client, session_factory, tokens = booking_env
    _, req1_id, req2_id, ride_ids = await _seed_commute_and_requests(client, tokens, seats=1)
    cid_res = await client.get(
        "/commutes", headers={"Authorization": f"Bearer {tokens['driver']}"}
    )
    cid = cid_res.json()[0]["id"]

    # Both riders request the same single-seat ride dates
    b1 = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['r1']}", "Idempotency-Key": "idem-r1"},
        json={
            "commute_id": cid,
            "rider_request_id": req1_id,
            "ride_ids": ride_ids[:2],
            "meeting_mode": "route",
            "message": "See you at gate!",
        },
    )
    assert b1.status_code == 201
    gid1 = b1.json()["request_group_id"]

    # Idempotency replay returns same group with ALL bookings (not just first)
    b1_replay = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['r1']}", "Idempotency-Key": "idem-r1"},
        json={
            "commute_id": cid,
            "rider_request_id": req1_id,
            "ride_ids": ride_ids[:2],
            "meeting_mode": "route",
        },
    )
    assert b1_replay.json()["request_group_id"] == gid1
    assert len(b1_replay.json()["bookings"]) == 2

    # Duplicate active booking without idempotency key fails 409
    b1_dup = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['r1']}"},
        json={
            "commute_id": cid,
            "rider_request_id": req1_id,
            "ride_ids": ride_ids[:1],
            "meeting_mode": "route",
        },
    )
    assert b1_dup.status_code == 409

    b2 = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['r2']}"},
        json={
            "commute_id": cid,
            "rider_request_id": req2_id,
            "ride_ids": ride_ids[:2],
            "meeting_mode": "door",
        },
    )
    assert b2.status_code == 201
    gid2 = b2.json()["request_group_id"]

    # Race two concurrent accepts for the last seat
    res_a, res_b = await asyncio.gather(
        client.post(
            f"/bookings/groups/{gid1}/accept",
            headers={"Authorization": f"Bearer {tokens['driver']}"},
        ),
        client.post(
            f"/bookings/groups/{gid2}/accept",
            headers={"Authorization": f"Bearer {tokens['driver']}"},
        ),
    )
    statuses = sorted([res_a.status_code, res_b.status_code])
    assert statuses == [200, 409]

    # Exactly 2 accepted bookings (1 per ride date) in DB
    async with session_factory() as s:
        accepted = (await s.scalars(select(Booking).where(Booking.status == "accepted"))).all()
        assert len(accepted) == 2


@pytest.mark.asyncio
async def test_partial_accept_cancel_and_commute_edit_lock(
    booking_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str]],
) -> None:
    client, session_factory, tokens = booking_env
    cid, req1_id, _, ride_ids = await _seed_commute_and_requests(client, tokens, seats=2)

    b1 = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['r1']}"},
        json={
            "commute_id": cid,
            "rider_request_id": req1_id,
            "ride_ids": ride_ids,
            "meeting_mode": "route",
        },
    )
    assert b1.status_code == 201
    gid = b1.json()["request_group_id"]
    first_booking_id = b1.json()["bookings"][0]["id"]

    # Partial accept (only first date)
    acc = await client.post(
        f"/bookings/groups/{gid}/accept",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={"booking_ids": [first_booking_id]},
    )
    assert acc.status_code == 200
    assert len(acc.json()["bookings"]) == 1

    # Editing commute schedule/route while future accepted booking exists returns 409
    edit_blocked = await client.patch(
        f"/commutes/{cid}",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={"depart_local_time": "09:00:00"},
    )
    assert edit_blocked.status_code == 409

    # Cancel single booking releases seat and logs to audit_log
    can = await client.post(
        f"/bookings/{first_booking_id}/cancel",
        headers={"Authorization": f"Bearer {tokens['r1']}"},
        json={"reason": "Sick today"},
    )
    assert can.status_code == 200
    assert can.json()["status"] == "cancelled_by_rider"

    # Cancel remaining commute dates
    can_dates = await client.post(
        f"/commutes/{cid}/cancel-dates",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
        json={"cancel_all": True, "reason": "On leave"},
    )
    assert can_dates.status_code == 200
    assert can_dates.json()["cancelled_rides"] >= 1

    async with session_factory() as s:
        audits = (await s.scalars(select(AuditLog))).all()
        assert len(audits) >= 3
