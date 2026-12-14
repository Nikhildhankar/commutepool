from unittest.mock import AsyncMock

import httpx
import pytest

from app.core.db import get_db
from app.main import app


@pytest.mark.asyncio
async def test_health_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    """Returns 200 when both DB and OSRM respond cleanly."""
    mock_session = AsyncMock()
    mock_session.execute = AsyncMock(return_value=None)

    async def override_get_db():
        yield mock_session

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr("app.main.check_osrm", AsyncMock(return_value=True))

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok", "db": "ok", "osrm": "ok"}
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_health_degraded_when_osrm_down(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keeps readiness healthy while reporting an unavailable routing service."""
    mock_session = AsyncMock()
    mock_session.execute = AsyncMock(return_value=None)

    async def override_get_db():
        yield mock_session

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr("app.main.check_osrm", AsyncMock(return_value=False))

    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "degraded", "db": "ok", "osrm": "error"}
    finally:
        app.dependency_overrides.clear()
