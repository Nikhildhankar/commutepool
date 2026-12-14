from collections.abc import AsyncIterator
from datetime import timedelta

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.rate_limit import rate_limiter
from app.main import app
from app.models.auth import Community
from app.routing import FakeRoutingProvider
from app.services.commutes import get_routing_provider
from app.services.ride_gen import today_local


@pytest_asyncio.fixture
async def client_ctx() -> AsyncIterator[httpx.AsyncClient]:
    rate_limiter.reset()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with session_factory() as seed:
        seed.add(Community(name="CommutePool Open", timezone="Asia/Kolkata"))
        await seed.commit()

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_routing_provider] = lambda: FakeRoutingProvider()

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


async def _signup_and_login(
    client: httpx.AsyncClient, name: str, phone: str, upi_id: str | None = None
) -> dict[str, str]:
    await client.post(
        "/auth/register",
        json={"name": name, "phone": phone, "password": "strong-password-1"},
    )
    tok = (
        await client.post(
            "/auth/login", json={"identifier": phone, "password": "strong-password-1"}
        )
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {tok}"}
    if upi_id:
        res = await client.patch("/me", json={"upi_id": upi_id}, headers=headers)
        assert res.status_code == 200
    return headers


@pytest.mark.asyncio
async def test_upi_status_demand_stats_and_live_gps_share(client_ctx: httpx.AsyncClient) -> None:
    client = client_ctx
    d_hdr = await _signup_and_login(client, "Rohit Sahu", "9876501111", upi_id="rohit@okicici")
    r_hdr = await _signup_and_login(client, "Priya Verma", "9876502222")
    outsider_hdr = await _signup_and_login(client, "Other User", "9876503333")

    # Driver adds vehicle and posts commute
    await client.put(
        "/me/vehicle",
        json={"make": "Swift", "colour": "White", "plate": "CG 04 AB 1234", "seats": 4},
        headers=d_hdr,
    )
    today = today_local()
    commute = (
        await client.post(
            "/commutes",
            json={
                "origin_lat": 21.2408,
                "origin_lng": 81.6626,
                "dest_lat": 21.1938,
                "dest_lng": 81.3509,
                "origin_label": "Telibandha",
                "dest_label": "Sector 6",
                "depart_local_time": "08:30",
                "window_min": 15,
                "days_mask": 127,
                "seats": 2,
                "max_detour_min": 10,
                "start_date": str(today),
                "end_date": str(today + timedelta(days=7)),
                "smoking_ok": False,
            },
            headers=d_hdr,
        )
    ).json()

    # Rider posts matching request
    req = (
        await client.post(
            "/requests",
            json={
                "pickup_lat": 21.2408,
                "pickup_lng": 81.6626,
                "dropoff_lat": 21.1938,
                "dropoff_lng": 81.3509,
                "pickup_label": "Telibandha",
                "dropoff_label": "Sector 6",
                "window_start_local": "08:30",
                "window_min": 15,
                "days_mask": 127,
                "max_walk_m": 800,
                "start_date": str(today),
                "end_date": str(today + timedelta(days=7)),
            },
            headers=r_hdr,
        )
    ).json()

    # Driver demand preview shows waiting rider (~300 m blurred, no PII)
    demand = (await client.get(f"/commutes/{commute['id']}/demand", headers=d_hdr)).json()
    assert demand["waiting_riders"] == 1
    assert len(demand["approx_points"]) == 1
    assert set(demand["approx_points"][0].keys()) == {"lat", "lng"}

    matches = (await client.get(f"/requests/{req['id']}/matches", headers=r_hdr)).json()
    ride_id = matches["matches"][0]["available_dates"][0]["ride_id"]

    # Rider requests booking -> UPI hidden before acceptance
    grp_res = await client.post(
        "/bookings",
        json={
            "rider_request_id": req["id"],
            "commute_id": commute["id"],
            "ride_ids": [ride_id],
            "meeting_mode": "route",
        },
        headers=r_hdr,
    )
    assert grp_res.status_code == 201, grp_res.text
    grp = grp_res.json()
    booking_id = grp["bookings"][0]["id"]
    pre_detail = (await client.get(f"/bookings/{booking_id}", headers=r_hdr)).json()
    assert pre_detail["details_revealed"] is False
    assert pre_detail["driver_upi_id"] is None

    # Driver accepts -> UPI revealed
    await client.post(
        f"/bookings/groups/{grp['request_group_id']}/accept",
        json={"booking_ids": [booking_id]},
        headers=d_hdr,
    )
    post_detail = (await client.get(f"/bookings/{booking_id}", headers=r_hdr)).json()
    assert post_detail["details_revealed"] is True
    assert post_detail["driver_upi_id"] == "rohit@okicici"

    # Ride-day status pill
    st_res = await client.post(
        f"/bookings/{booking_id}/status", json={"status": "on_the_way"}, headers=d_hdr
    )
    assert st_res.status_code == 200
    assert st_res.json()["trip_status"] == "on_the_way"

    # Outsider cannot start live share
    assert (
        await client.post(f"/bookings/{booking_id}/share-live", headers=outsider_hdr)
    ).status_code == 404

    # Rider starts live GPS share & pushes location
    share = (
        await client.post(f"/bookings/{booking_id}/share-live", headers=r_hdr)
    ).json()
    token = share["share_token"]
    await client.post(
        f"/bookings/{booking_id}/location",
        json={"lat": 21.22, "lng": 81.50},
        headers=r_hdr,
    )

    # Public /track/{token} returns live pin without phone/email PII
    track = (await client.get(f"/track/{token}")).json()
    assert track["last_lat"] == 21.22
    assert track["last_lng"] == 81.50
    assert "phone" not in track
    assert "email" not in track

    # Stop live share -> /track/{token} returns 410 Gone
    await client.delete(f"/bookings/{booking_id}/share-live", headers=r_hdr)
    assert (await client.get(f"/track/{token}")).status_code == 410

    # Monthly stats
    stats = (await client.get("/me/stats", headers=r_hdr)).json()
    assert stats["completed_rides"] >= 1
    assert stats["estimated_savings_paise"] > 0
