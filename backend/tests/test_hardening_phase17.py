import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_csrf_origin_guard_rejects_foreign_origin():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/auth/login",
            json={"email": "a@example.com", "password": "password123"},
            headers={"Origin": "https://evil.example.com"},
        )
        assert res.status_code == 403
        assert res.json()["detail"]["code"] == "csrf_origin_rejected"


@pytest.mark.asyncio
async def test_places_reverse_fallback_and_cache(monkeypatch):
    orig_get = httpx.AsyncClient.get

    async def fake_get(self, url, *args, **kwargs):
        if "nominatim" in str(url):
            raise httpx.ConnectError("offline")
        return await orig_get(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/places/reverse", params={"lat": 21.2408, "lng": 81.6626})
        assert res.status_code == 200
        body = res.json()
        assert body["label"].startswith("Pinned (21.241")
