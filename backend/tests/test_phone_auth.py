from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.db import Base, get_db
from app.core.rate_limit import rate_limiter
from app.core.security import normalize_phone
from app.main import app
from app.models.auth import Community, OtpVerification
from app.services.sms import MemorySmsSender, SmsDeliveryError, get_sms_sender


@pytest_asyncio.fixture
async def client_and_sms() -> AsyncIterator[
    tuple[httpx.AsyncClient, MemorySmsSender, async_sessionmaker]
]:
    rate_limiter.reset()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with session_factory() as seed:
        seed.add(Community(name="CommutePool Open", timezone="Asia/Kolkata"))
        await seed.commit()

    sms = MemorySmsSender()

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_sms_sender] = lambda: sms

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, sms, session_factory
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


def test_normalize_phone_variants() -> None:
    assert normalize_phone("9876543210") == "+919876543210"
    assert normalize_phone("098765 43210") == "+919876543210"
    assert normalize_phone("+91 98765-43210") == "+919876543210"
    with pytest.raises(ValueError):
        normalize_phone("12345")


@pytest.mark.asyncio
async def test_phone_otp_signup_and_login(client_and_sms) -> None:
    client, sms, _ = client_and_sms

    # 1. Send OTP for registration
    res = await client.post("/auth/otp/send", json={"phone": "9876543210", "purpose": "register"})
    assert res.status_code == 200
    assert res.json()["phone"] == "+919876543210"
    assert len(sms.sent) == 1
    code = sms.sent[0].code

    # 2. Verify without name on new user fails with name_required
    res_no_name = await client.post(
        "/auth/otp/verify", json={"phone": "9876543210", "code": code}
    )
    assert res_no_name.status_code == 400
    assert res_no_name.json()["detail"]["code"] == "name_required"

    # 3. Verify with name + optional password creates verified user and logs in
    res_ok = await client.post(
        "/auth/otp/verify",
        json={
            "phone": "9876543210",
            "code": code,
            "name": "Aarav Sharma",
            "password": "strong-password-1",
        },
    )
    assert res_ok.status_code == 200
    token = res_ok.json()["access_token"]

    me = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["phone"] == "+919876543210"
    assert me.json()["phone_verified_at"] is not None
    assert me.json()["email"] is None

    # 4. Also supports Phone + Password login
    pw_login = await client.post(
        "/auth/login",
        json={"identifier": "98765 43210", "password": "strong-password-1"},
    )
    assert pw_login.status_code == 200
    assert "access_token" in pw_login.json()


@pytest.mark.asyncio
async def test_otp_lockout_after_5_wrong_attempts(client_and_sms) -> None:
    client, sms, _ = client_and_sms

    res = await client.post("/auth/otp/send", json={"phone": "9876500001", "purpose": "login"})
    assert res.status_code == 200
    real_code = sms.sent[0].code
    wrong_code = "000000" if real_code != "000000" else "999999"

    for attempt in range(5):
        r = await client.post(
            "/auth/otp/verify",
            json={"phone": "9876500001", "code": wrong_code, "name": "Test User"},
        )
        if attempt < 4:
            assert r.status_code == 400
        else:
            assert r.status_code == 429
            assert r.json()["detail"]["code"] == "otp_locked"

    # Even the real code is now rejected because the OTP was invalidated
    r_real = await client.post(
        "/auth/otp/verify",
        json={"phone": "9876500001", "code": real_code, "name": "Test User"},
    )
    assert r_real.status_code == 400


@pytest.mark.asyncio
async def test_otp_expiry_and_profile_phone_change(client_and_sms) -> None:
    client, sms, session_factory = client_and_sms

    await client.post("/auth/otp/send", json={"phone": "9876500002", "purpose": "register"})
    c1 = sms.sent[-1].code
    reg = await client.post(
        "/auth/otp/verify",
        json={"phone": "9876500002", "code": c1, "name": "Priya Verma"},
    )
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Changing phone directly normalizes & updates without OTP
    ok_patch = await client.patch(
        "/me",
        json={"phone": "9876500003"},
        headers=headers,
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["phone"] == "+919876500003"

    # Expired OTP rejection check
    await client.post("/auth/otp/send", json={"phone": "9876500004", "purpose": "login"})
    c3 = sms.sent[-1].code
    async with session_factory() as s:
        await s.execute(
            update(OtpVerification)
            .where(OtpVerification.phone == "+919876500004")
            .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        await s.commit()
    exp_res = await client.post(
        "/auth/otp/verify",
        json={"phone": "9876500004", "code": c3, "name": "Late User"},
    )
    assert exp_res.status_code == 400


@pytest.mark.asyncio
async def test_sms_gateway_failure_returns_502_and_rolls_back(client_and_sms) -> None:
    client, sms, _ = client_and_sms

    class FailingSmsSender:
        async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
            raise SmsDeliveryError("upstream gateway error")

    app.dependency_overrides[get_sms_sender] = lambda: FailingSmsSender()
    fail_res = await client.post(
        "/auth/otp/send", json={"phone": "9876500099", "purpose": "login"}
    )
    assert fail_res.status_code == 502
    assert fail_res.json()["detail"]["code"] == "sms_delivery_failed"

    # Because the failed attempt rolled back, immediate retry with working sender succeeds
    app.dependency_overrides[get_sms_sender] = lambda: sms
    ok_res = await client.post(
        "/auth/otp/send", json={"phone": "9876500099", "purpose": "login"}
    )
    assert ok_res.status_code == 200
