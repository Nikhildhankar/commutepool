from typing import Annotated

import httpx
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.routers.auth import router as auth_router
from app.routers.bookings import router as bookings_router
from app.routers.commutes import router as commutes_router
from app.routers.matches import router as matches_router
from app.routers.me import router as me_router
from app.routers.notifications import router as notifications_router
from app.routers.requests import router as requests_router
from app.routers.safety import router as safety_router

app = FastAPI(title="CommutePool API", version="0.1.0")
app.include_router(auth_router)
app.include_router(me_router)
app.include_router(commutes_router)
app.include_router(requests_router)
app.include_router(matches_router)
app.include_router(bookings_router)
app.include_router(notifications_router)
app.include_router(safety_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.allowed_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)


async def check_osrm() -> bool:
    """Return True when the configured OSRM instance responds cleanly."""
    probe_url = f"{settings.osrm_url.rstrip('/')}/nearest/v1/driving/81.6296,21.2514"
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            response = await client.get(probe_url)
            return response.status_code == 200
    except httpx.HTTPError:
        return False


@app.get("/health")
async def health(db: Annotated[AsyncSession, Depends(get_db)]) -> JSONResponse:
    """Verify PostgreSQL/PostGIS and OSRM connectivity."""
    db_ok = False
    try:
        await db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    osrm_ok = await check_osrm()
    healthy = db_ok and osrm_ok
    payload = {
        "status": "ok" if healthy else "degraded",
        "db": "ok" if db_ok else "error",
        "osrm": "ok" if osrm_ok else "error",
    }
    return JSONResponse(status_code=200 if healthy else 503, content=payload)
