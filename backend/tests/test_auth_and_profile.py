from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.rate_limit import rate_limiter
from app.main import app
from app.models.auth import Community, CommunityDomain, EmailVerification, User, Vehicle
from app.schemas.auth import UserPublicOut
from app.services.email import MemoryEmailSender, get_email_sender


@pytest_asyncio.fixture
async def client_and_mail() -> AsyncIterator[
    tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker]
]:
    rate_limiter.reset()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with session_factory() as seed:
        comm = Community(name="Bhilai Campus", timezone="Asia/Kolkata")
        seed.add(comm)
        await seed.flush()
        seed.add(CommunityDomain(community_id=comm.id, domain="campus.edu.in"))
        await seed.commit()

    mail = MemoryEmailSender()

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_email_sender] = lambda: mail

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, mail, session_factory
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.mark.asyncio
async def test_register_domain_check_and_unverified_blocked(
    client_and_mail: tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import settings

    client, mail, _ = client_and_mail

    # Auto-verified when require_email_verification=False (local dev default)
    monkeypatch.setattr(settings, "require_email_verification", False)
    auto_reg = await client.post(
        "/auth/register",
        json={
            "name": "Auto User",
            "email": "auto.user@gmail.com",
            "password": "strongpassword1",
        },
    )
    assert auto_reg.status_code == 201
    assert auto_reg.json()["verified"] is True

    # Enable verification gate and test 6-digit code flow
    monkeypatch.setattr(settings, "require_email_verification", True)

    # Any personal email (e.g. @gmail.com) is allowed and sends 6-digit verification code
    open_reg = await client.post(
        "/auth/register",
        json={
            "name": "Asha",
            "email": "asha.personal@gmail.com",
            "password": "strongpassword1",
        },
    )
    assert open_reg.status_code == 201
    assert len(mail.sent) == 1

    # Domain-matched email also succeeds and sends 6-digit code
    ok = await client.post(
        "/auth/register",
        json={
            "name": "Meera Sharma",
            "email": "meera@campus.edu.in",
            "password": "strongpassword1",
        },
    )
    assert ok.status_code == 201
    assert len(mail.sent) == 2
    code = mail.sent[1].code
    assert code is not None and len(code) == 6

    # Login before verification gives token, but /me is blocked (403)
    login = await client.post(
        "/auth/login",
        json={"email": "meera@campus.edu.in", "password": "strongpassword1"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    blocked = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert blocked.status_code == 403

    # Verify with wrong code fails, then right code succeeds
    wrong_verify = await client.post(
        "/auth/verify",
        json={"email": "meera@campus.edu.in", "code": "000000"},
    )
    if code != "000000":
        assert wrong_verify.status_code == 400

    verified = await client.post(
        "/auth/verify",
        json={"email": "meera@campus.edu.in", "code": code},
    )
    assert verified.status_code == 200

    # Now /me succeeds
    me = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "meera@campus.edu.in"


@pytest.mark.asyncio
async def test_login_generic_401_and_rate_limit(
    client_and_mail: tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker],
) -> None:
    client, _, _ = client_and_mail
    await client.post(
        "/auth/register",
        json={"name": "Karan", "email": "karan@campus.edu.in", "password": "strongpassword1"},
    )

    r_missing = await client.post(
        "/auth/login",
        json={"email": "nobody@campus.edu.in", "password": "wrongpassword"},
    )
    r_wrong_pw = await client.post(
        "/auth/login",
        json={"email": "karan@campus.edu.in", "password": "wrongpassword"},
    )
    assert r_missing.status_code == 401
    assert r_wrong_pw.status_code == 401
    assert r_missing.json() == r_wrong_pw.json()

    # Trigger rate limit after 5 attempts on same email
    for _ in range(4):
        await client.post(
            "/auth/login",
            json={"email": "karan@campus.edu.in", "password": "wrongpassword"},
        )
    r_limited = await client.post(
        "/auth/login",
        json={"email": "karan@campus.edu.in", "password": "wrongpassword"},
    )
    assert r_limited.status_code == 429


@pytest.mark.asyncio
async def test_refresh_rotation_and_reuse_detection(
    client_and_mail: tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker],
) -> None:
    client, mail, session_factory = client_and_mail
    await client.post(
        "/auth/register",
        json={"name": "Karan", "email": "karan@campus.edu.in", "password": "strongpassword1"},
    )
    if mail.sent:
        await client.post(
            "/auth/verify",
            json={"email": "karan@campus.edu.in", "code": mail.sent[0].code},
        )
    login = await client.post(
        "/auth/login",
        json={"email": "karan@campus.edu.in", "password": "strongpassword1"},
    )
    old_cookie = login.cookies.get("commutepool_refresh")
    assert old_cookie is not None

    # Rotate once -> succeeds with new cookie
    r1 = await client.post("/auth/refresh", cookies={"commutepool_refresh": old_cookie})
    assert r1.status_code == 200
    new_cookie = r1.cookies.get("commutepool_refresh")
    assert new_cookie is not None and new_cookie != old_cookie

    # Simulate old token replay after grace window -> revokes all user tokens
    async with session_factory() as s:
        from sqlalchemy import update

        from app.models.auth import RefreshToken

        await s.execute(
            update(RefreshToken).values(revoked_at=datetime.now(UTC) - timedelta(seconds=30))
        )
        # Keep the newest token unrevoked before replay check
        latest = await s.scalar(
            __import__("sqlalchemy").select(RefreshToken).order_by(RefreshToken.id.desc())
        )
        latest.revoked_at = None
        await s.commit()

    replay = await client.post("/auth/refresh", cookies={"commutepool_refresh": old_cookie})
    assert replay.status_code == 401

    # Newest cookie was also revoked by reuse detection
    after_reuse = await client.post("/auth/refresh", cookies={"commutepool_refresh": new_cookie})
    assert after_reuse.status_code == 401


@pytest.mark.asyncio
async def test_profile_vehicle_and_public_schema_hides_pii(
    client_and_mail: tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker],
) -> None:
    client, mail, _ = client_and_mail
    await client.post(
        "/auth/register",
        json={"name": "Karan Verma", "email": "karan@campus.edu.in", "password": "strongpassword1"},
    )
    if mail.sent:
        await client.post(
            "/auth/verify",
            json={"email": "karan@campus.edu.in", "code": mail.sent[0].code},
        )
    login = await client.post(
        "/auth/login",
        json={"email": "karan@campus.edu.in", "password": "strongpassword1"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    patched = await client.patch(
        "/me",
        headers=headers,
        json={"phone": "9876543210", "smoking_ok": False},
    )
    assert patched.status_code == 200
    assert patched.json()["phone"] == "+919876543210"

    veh = await client.put(
        "/me/vehicle",
        headers=headers,
        json={"make": "Maruti Swift", "colour": "White", "plate": "CG 07 AB 1234", "seats": 4},
    )
    assert veh.status_code == 200
    assert veh.json()["plate"] == "CG 07 AB 1234"

    # Verify UserPublicOut omits phone, plate, and email
    dummy_user = User(id=1, community_id=1, email="karan@campus.edu.in", password_hash="x",
                      name="Karan Verma", phone="9876543210", smoking_ok=False)
    dummy_user.vehicle = Vehicle(
        user_id=1, make="Maruti Swift", colour="White", plate="CG 07 AB 1234", seats=4
    )
    pub = UserPublicOut.from_user(dummy_user).model_dump()
    assert pub["display_name"] == "Karan V."
    assert pub["vehicle_make"] == "Maruti Swift"
    assert "phone" not in pub
    assert "plate" not in pub
    assert "email" not in pub


@pytest.mark.asyncio
async def test_expired_verification_code_rejected(
    client_and_mail: tuple[httpx.AsyncClient, MemoryEmailSender, async_sessionmaker],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "require_email_verification", True)
    client, mail, session_factory = client_and_mail
    await client.post(
        "/auth/register",
        json={"name": "Meera", "email": "meera2@campus.edu.in", "password": "strongpassword1"},
    )
    code = mail.sent[0].code
    async with session_factory() as s:
        from sqlalchemy import update

        await s.execute(
            update(EmailVerification).values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        await s.commit()

    resp = await client.post(
        "/auth/verify",
        json={"email": "meera2@campus.edu.in", "code": code},
    )
    assert resp.status_code == 400
