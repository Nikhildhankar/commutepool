from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.auth import Community, User, Vehicle
from app.models.commute import Ride
from app.models.safety import EmailOutbox, Notification
from app.routing import FakeRoutingProvider
from app.services.commutes import get_routing_provider
from app.services.notifications import (
    dispatch_email_outbox,
    emit_notification,
    expire_past_pending_bookings,
)
from app.services.ride_gen import today_local


@pytest_asyncio.fixture
async def phase7_env() -> AsyncIterator[
    tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], dict[str, int]]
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
            name="Karan Verma",
            phone="9876543210",
            verified_at=now,
        )
        rider = User(
            community_id=comm.id,
            email="meera@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Meera Sharma",
            phone="9123456789",
            verified_at=now,
        )
        s.add_all([driver, rider])
        await s.flush()
        s.add(Vehicle(user_id=driver.id, make="Swift", colour="White", plate="CG07AB1234", seats=4))
        await s.commit()

        tokens = {
            "driver": create_access_token(driver.id, comm.id),
            "rider": create_access_token(rider.id, comm.id),
        }
        ids = {"driver": driver.id, "rider": rider.id}

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_routing_provider] = lambda: FakeRoutingProvider()

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, session_factory, tokens, ids
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.mark.asyncio
async def test_contact_reveal_window_my_rides_and_notifications(
    phase7_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], dict[str, int]],
) -> None:
    client, session_factory, tokens, ids = phase7_env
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
            "seats": 2,
            "max_detour_min": 15,
            "start_date": str(today),
        },
    )
    cid = c_res.json()["id"]

    r_res = await client.post(
        "/requests",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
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
    rid = r_res.json()["id"]
    m_res = await client.get(
        f"/requests/{rid}/matches", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    ride_id = m_res.json()["matches"][0]["available_dates"][0]["ride_id"]

    b_res = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "commute_id": cid,
            "rider_request_id": rid,
            "ride_ids": [ride_id],
            "meeting_mode": "route",
        },
    )
    bid = b_res.json()["bookings"][0]["id"]
    gid = b_res.json()["request_group_id"]

    # Before acceptance: phone, plate, and exact coords are hidden
    pre = await client.get(
        f"/bookings/{bid}", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    assert pre.status_code == 200
    assert pre.json()["details_revealed"] is False
    assert pre.json()["other_user_phone"] is None
    assert pre.json()["vehicle_plate"] is None
    assert pre.json()["pickup_exact"] is None
    assert "does not handle money" in pre.json()["cost_disclaimer"]

    # Driver received 1 new_request notification
    d_notifs = await client.get(
        "/notifications", headers={"Authorization": f"Bearer {tokens['driver']}"}
    )
    assert len(d_notifs.json()) == 1
    assert d_notifs.json()[0]["type"] == "new_request"

    # My rides -> requests tab (hides raw driver origin/dest labels while pending)
    req_tab = await client.get(
        "/me/rides?tab=requests", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    assert len(req_tab.json()) == 1
    assert req_tab.json()[0]["origin_label"] == "Approx. pickup area"

    # Driver accepts -> details revealed + rider notified
    acc = await client.post(
        f"/bookings/groups/{gid}/accept",
        headers={"Authorization": f"Bearer {tokens['driver']}"},
    )
    assert acc.status_code == 200

    post = await client.get(
        f"/bookings/{bid}", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    assert post.json()["details_revealed"] is True
    assert post.json()["other_user_phone"] == "9876543210"
    assert post.json()["vehicle_plate"] == "CG07AB1234"
    assert post.json()["pickup_exact"] is not None

    # Dedupe key prevents duplicate notifications
    async with session_factory() as s:
        dup = await emit_notification(
            s, ids["driver"], "new_request", {}, f"new_request:{gid}:{ids['driver']}", "new_request"
        )
        assert dup is False
        sent = await dispatch_email_outbox(s)
        assert sent >= 2
        outbox = (await s.scalars(select(EmailOutbox))).all()
        assert all(row.status == "sent" for row in outbox)

        # Move ride_date 3 days into the past -> reveal window expired (>24h)
        await s.execute(
            update(Ride)
            .where(Ride.id == ride_id)
            .values(ride_date=today - timedelta(days=3))
        )
        await s.commit()

    expired_reveal = await client.get(
        f"/bookings/{bid}", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    assert expired_reveal.json()["details_revealed"] is False
    assert expired_reveal.json()["other_user_phone"] is None
    assert expired_reveal.json()["vehicle_plate"] is None


@pytest.mark.asyncio
async def test_block_report_expiry_and_account_deletion(
    phase7_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], dict[str, int]],
) -> None:
    client, session_factory, tokens, ids = phase7_env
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
            "seats": 2,
            "max_detour_min": 15,
            "start_date": str(today),
        },
    )
    cid = c_res.json()["id"]

    r_res = await client.post(
        "/requests",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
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
    rid = r_res.json()["id"]
    m_res = await client.get(
        f"/requests/{rid}/matches", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    ride_id = m_res.json()["matches"][0]["available_dates"][0]["ride_id"]

    await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "commute_id": cid,
            "rider_request_id": rid,
            "ride_ids": [ride_id],
            "meeting_mode": "route",
        },
    )

    # Report & block driver
    rep = await client.post(
        "/reports",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={"reported_id": ids["driver"], "reason": "No-show", "details": "Did not arrive"},
    )
    assert rep.status_code == 201

    blk = await client.post(
        "/blocks",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={"blocked_id": ids["driver"]},
    )
    assert blk.status_code == 201
    assert blk.json()["cancelled_bookings"] == 1

    # Blocked driver disappears from matches AND direct POST /bookings returns 404
    after_blk = await client.get(
        f"/requests/{rid}/matches", headers={"Authorization": f"Bearer {tokens['rider']}"}
    )
    assert after_blk.json()["matches"] == []

    direct_blocked = await client.post(
        "/bookings",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "commute_id": cid,
            "rider_request_id": rid,
            "ride_ids": [ride_id],
            "meeting_mode": "route",
        },
    )
    assert direct_blocked.status_code == 404

    # Invalid booking_id on /reports returns 404
    bad_rep = await client.post(
        "/reports",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={"reported_id": ids["driver"], "booking_id": 99999, "reason": "Test"},
    )
    assert bad_rep.status_code == 404

    # Account deletion scrubs PII and blocks further /me access
    deleted = await client.delete("/me", headers={"Authorization": f"Bearer {tokens['rider']}"})
    assert deleted.status_code == 204
    me_after = await client.get("/me", headers={"Authorization": f"Bearer {tokens['rider']}"})
    assert me_after.status_code == 401

    async with session_factory() as s:
        n_count = len((await s.scalars(select(Notification))).all())
        assert n_count >= 1
        expired = await expire_past_pending_bookings(s, today=today + timedelta(days=90))
        assert expired == 0
