from collections.abc import AsyncIterator
from datetime import UTC, datetime, time

import httpx
import pytest
import pytest_asyncio
from hypothesis import given
from hypothesis import settings as h_settings
from hypothesis import strategies as st
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.security import create_access_token, hash_password
from app.geo import haversine_m
from app.main import app
from app.matching import Stage1Candidate, evaluate_stage2_matches
from app.models.auth import Community, User, Vehicle
from app.models.commute import DriverCommute, RiderRequest
from app.routing import FakeRoutingProvider
from app.services.commutes import get_routing_provider
from app.services.ride_gen import today_local


@pytest_asyncio.fixture
async def match_env() -> AsyncIterator[
    tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider]
]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    now = datetime.now(UTC)
    async with session_factory() as s:
        c1 = Community(name="Bhilai Campus", timezone="Asia/Kolkata")
        c2 = Community(name="Other Campus", timezone="Asia/Kolkata")
        s.add_all([c1, c2])
        await s.flush()

        d1 = User(
            community_id=c1.id,
            email="karan@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Karan Verma",
            phone="9999999999",
            smoking_ok=False,
            verified_at=now,
        )
        d2 = User(
            community_id=c1.id,
            email="anita@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Anita Rao",
            phone="8888888888",
            smoking_ok=True,
            verified_at=now,
        )
        rider = User(
            community_id=c1.id,
            email="meera@campus.edu",
            password_hash=hash_password("strongpass1"),
            name="Meera Sharma",
            verified_at=now,
        )
        outsider = User(
            community_id=c2.id,
            email="raj@other.edu",
            password_hash=hash_password("strongpass1"),
            name="Raj",
            verified_at=now,
        )
        s.add_all([d1, d2, rider, outsider])
        await s.flush()
        s.add_all([
            Vehicle(user_id=d1.id, make="Swift", colour="White", plate="CG07AB1234", seats=4),
            Vehicle(user_id=d2.id, make="i20", colour="Red", plate="CG07CD5678", seats=4),
        ])
        await s.commit()

        tokens = {
            "d1": create_access_token(d1.id, c1.id),
            "d2": create_access_token(d2.id, c1.id),
            "rider": create_access_token(rider.id, c1.id),
            "outsider": create_access_token(outsider.id, c2.id),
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
async def test_matching_end_to_end_filters_privacy_and_outage(
    match_env: tuple[httpx.AsyncClient, async_sessionmaker, dict[str, str], FakeRoutingProvider],
) -> None:
    client, _, tokens, routing = match_env
    today = today_local()

    # Driver 1: Raipur (21.2514, 81.6296) -> Bhilai (21.1938, 81.3509) at 08:30
    c_fwd = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['d1']}"},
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
            "smoking_ok": False,
        },
    )
    assert c_fwd.status_code == 201

    # Driver 1 reverse commute: Bhilai -> Raipur (must never match!)
    c_rev = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['d1']}"},
        json={
            "origin_lat": 21.1938,
            "origin_lng": 81.3509,
            "dest_lat": 21.2514,
            "dest_lng": 81.6296,
            "origin_label": "Bhilai",
            "dest_label": "Raipur",
            "depart_local_time": "08:30:00",
            "window_min": 10,
            "days_mask": 127,
            "seats": 2,
            "max_detour_min": 15,
            "start_date": str(today),
            "smoking_ok": False,
        },
    )
    assert c_rev.status_code == 201

    # Driver 2: same direction but smoking_ok=True (excluded by non_smoking_only=True)
    c_smoke = await client.post(
        "/commutes",
        headers={"Authorization": f"Bearer {tokens['d2']}"},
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
            "smoking_ok": True,
        },
    )
    assert c_smoke.status_code == 201

    # Rider request along Raipur -> Bhilai
    req = await client.post(
        "/requests",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
        json={
            "pickup_lat": 21.2400,
            "pickup_lng": 81.5700,
            "dropoff_lat": 21.2050,
            "dropoff_lng": 81.4050,
            "pickup_label": "Mid East",
            "dropoff_label": "Mid West",
            "window_start_local": "08:40:00",
            "window_min": 20,
            "days_mask": 127,
            "max_walk_m": 1500,
            "start_date": str(today),
            "non_smoking_only": True,
        },
    )
    assert req.status_code == 201
    rid = req.json()["id"]

    # Matches return only c_fwd
    res = await client.get(
        f"/requests/{rid}/matches?sort=best",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
    )
    assert res.status_code == 200
    matches = res.json()["matches"]
    assert len(matches) == 1
    assert matches[0]["category"] == "general"

    # Filtering by ?category=office excludes general-only? No, general matches all;
    # filtering by ?category=college also includes general
    college_res = await client.get(
        f"/requests/{rid}/matches?category=college",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
    )
    assert college_res.status_code == 200
    assert len(college_res.json()["matches"]) == 1
    m = matches[0]
    assert m["commute_id"] == c_fwd.json()["id"]
    assert 0 <= m["score"] <= 100
    assert m["driver"]["display_name"] == "Karan V."
    # Privacy: no phone, plate, or email; endpoints blurred; route trimmed 500m
    assert "phone" not in m["driver"]
    assert "plate" not in m["driver"]
    assert "email" not in m["driver"]
    assert haversine_m(
        (21.2514, 81.6296),
        (m["driver_origin_approx"]["lat"], m["driver_origin_approx"]["lng"]),
    ) > 0
    if m["trimmed_route"]:
        first_pt = (m["trimmed_route"][0]["lat"], m["trimmed_route"][0]["lng"])
        assert haversine_m((21.2514, 81.6296), first_pt) >= 490.0

    # Outsider gets 404
    outsider_res = await client.get(
        f"/requests/{rid}/matches",
        headers={"Authorization": f"Bearer {tokens['outsider']}"},
    )
    assert outsider_res.status_code == 404

    # OSRM outage -> 503
    routing.fail_unavailable = True
    down_res = await client.get(
        f"/requests/{rid}/matches",
        headers={"Authorization": f"Bearer {tokens['rider']}"},
    )
    assert down_res.status_code == 503


@given(
    max_detour_min=st.sampled_from([0, 5, 10, 15, 20]),
    max_walk_m=st.sampled_from([200, 500, 800, 1200, 1500]),
    window_min=st.sampled_from([5, 10, 15, 20, 30]),
)
@h_settings(max_examples=15)
@pytest.mark.asyncio
async def test_matching_invariants_property(
    max_detour_min: int,
    max_walk_m: int,
    window_min: int,
) -> None:
    """Property test: limits never exceeded, deterministic ranking, score in [0, 100]."""
    today = today_local()
    routing = FakeRoutingProvider()
    origin = (21.2514, 81.6296)
    dest = (21.1938, 81.3509)
    route_res = await routing.route([origin, dest])

    commute = DriverCommute(
        id=1,
        user_id=1,
        community_id=1,
        origin_lat=origin[0],
        origin_lng=origin[1],
        dest_lat=dest[0],
        dest_lng=dest[1],
        origin_label="A",
        dest_label="B",
        depart_local_time=time(8, 30),
        window_min=10,
        days_mask=127,
        seats=2,
        max_detour_min=max_detour_min,
        start_date=today,
        smoking_ok=False,
        route_coords=[[p[0], p[1]] for p in route_res.geometry],
        route_duration_s=route_res.duration_s,
        route_distance_m=route_res.distance_m,
    )
    driver = User(
        id=1, community_id=1, email="k@c.edu", password_hash="x", name="Karan", smoking_ok=False
    )
    req = RiderRequest(
        id=1,
        user_id=2,
        community_id=1,
        pickup_lat=21.2400,
        pickup_lng=81.5700,
        dropoff_lat=21.2050,
        dropoff_lng=81.4050,
        pickup_label="P",
        dropoff_label="D",
        window_start_local=time(8, 40),
        window_min=window_min,
        days_mask=127,
        max_walk_m=max_walk_m,
        start_date=today,
    )
    from app.geo import project_point_onto_route

    p_proj = project_point_onto_route((req.pickup_lat, req.pickup_lng), route_res.geometry)
    d_proj = project_point_onto_route((req.dropoff_lat, req.dropoff_lng), route_res.geometry)
    cand = Stage1Candidate(
        commute=commute,
        driver=driver,
        p_proj=p_proj,
        d_proj=d_proj,
        available_dates=[(1, today, 2)],
        min_seats_left=2,
        est_pickup_s=8 * 3600 + 40 * 60,
        cheap_score=0.1,
    )

    m1 = await evaluate_stage2_matches([cand], req, routing, 500, sort_by="best")
    m2 = await evaluate_stage2_matches([cand], req, routing, 500, sort_by="best")
    assert m1 == m2
    for item in m1:
        assert 0 <= item.score <= 100
        assert item.detour_min <= max_detour_min
        assert item.walk_m <= max_walk_m
        assert item.time_diff_min <= window_min
