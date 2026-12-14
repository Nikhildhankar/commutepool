import logging
import re
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import engine, get_db
from app.routers.auth import router as auth_router
from app.routers.bookings import router as bookings_router
from app.routers.commutes import router as commutes_router
from app.routers.matches import router as matches_router
from app.routers.me import router as me_router
from app.routers.notifications import router as notifications_router
from app.routers.places import router as places_router
from app.routers.requests import router as requests_router
from app.routers.safety import router as safety_router
from app.routers.track import router as track_router

logger = logging.getLogger(__name__)
_WEAK_SECRETS = {"dev-secret-key-change-me", "change-me-to-a-long-random-secret", ""}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Validate security config in production and sync local SQLite schema."""
    if settings.env.lower() == "production":
        if settings.secret_key in _WEAK_SECRETS or len(settings.secret_key) < 32:
            raise RuntimeError("SECRET_KEY must be a strong >=32 char random secret in production")
        if not settings.cookie_secure:
            raise RuntimeError("COOKIE_SECURE must be true in production")
    elif settings.secret_key in _WEAK_SECRETS:
        logger.warning(
            "Using default development SECRET_KEY; set a strong SECRET_KEY before deploy."
        )

    if settings.database_url.startswith("sqlite"):
        alters = [
            "ALTER TABLE vehicles ADD COLUMN vehicle_type VARCHAR(24) NOT NULL DEFAULT 'car'",
            "ALTER TABLE vehicles ADD COLUMN engine_cc INTEGER",
            "ALTER TABLE driver_commutes ADD COLUMN custom_rate_paise_per_km INTEGER",
            "ALTER TABLE driver_commutes ADD COLUMN vehicle_options JSON NOT NULL DEFAULT '[]'",
            "ALTER TABLE users ADD COLUMN phone_verified_at DATETIME",
            "ALTER TABLE users ADD COLUMN upi_id VARCHAR(80)",
            "ALTER TABLE users ADD COLUMN trusted_contact_name VARCHAR(60)",
            "ALTER TABLE users ADD COLUMN trusted_contact_phone VARCHAR(32)",
            "ALTER TABLE bookings ADD COLUMN trip_status VARCHAR(24) NOT NULL DEFAULT 'scheduled'",
            "ALTER TABLE bookings ADD COLUMN trip_status_updated_at DATETIME",
            """CREATE TABLE IF NOT EXISTS ride_live_shares (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                share_token VARCHAR(64) NOT NULL UNIQUE,
                last_lat REAL,
                last_lng REAL,
                last_updated_at DATETIME,
                expires_at DATETIME NOT NULL,
                stopped_at DATETIME,
                created_at DATETIME NOT NULL
            )""",
            """CREATE TABLE IF NOT EXISTS otp_verifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                phone VARCHAR(32) NOT NULL,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                purpose VARCHAR(24) NOT NULL DEFAULT 'login',
                code_hash VARCHAR(64) NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at DATETIME NOT NULL,
                used_at DATETIME,
                created_at DATETIME NOT NULL
            )""",
            "CREATE INDEX IF NOT EXISTS ix_otp_verifications_phone ON otp_verifications(phone)",
            (
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone ON users(phone) "
                "WHERE phone IS NOT NULL AND deleted_at IS NULL"
            ),
        ]
        async with engine.begin() as conn:
            for stmt in alters:
                try:
                    await conn.execute(text(stmt))
                except Exception:
                    pass
    yield


app = FastAPI(title="CommutePool API", version="0.1.0", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(me_router)
app.include_router(commutes_router)
app.include_router(requests_router)
app.include_router(matches_router)
app.include_router(bookings_router)
app.include_router(notifications_router)
app.include_router(places_router)
app.include_router(safety_router)
app.include_router(track_router)

_CONFIGURED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in settings.allowed_origin.split(",")
    if origin.strip()
]
_ALLOWED_ORIGINS = {
    *_CONFIGURED_ORIGINS,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}


_VERCEL_ORIGIN_RE = re.compile(r"^https://commutepool[a-z0-9-]*\.vercel\.app$")


def _is_allowed_origin(origin: str) -> bool:
    cleaned = origin.rstrip("/")
    return cleaned in _ALLOWED_ORIGINS or bool(_VERCEL_ORIGIN_RE.match(cleaned))


@app.middleware("http")
async def csrf_origin_guard(request: Request, call_next):
    """Reject mutating browser requests whose Origin header is not in allowed origins."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        origin = request.headers.get("origin")
        if origin and not _is_allowed_origin(origin):
            return JSONResponse(
                status_code=403,
                content={
                    "detail": {
                        "code": "csrf_origin_rejected",
                        "message": "Origin not allowed",
                    }
                },
            )
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=_CONFIGURED_ORIGINS or ["http://localhost:5173"],
    allow_origin_regex=r"^https://commutepool[a-z0-9-]*\.vercel\.app$",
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


@app.get("/healthz")
async def healthz(db: Annotated[AsyncSession, Depends(get_db)]) -> JSONResponse:
    """Liveness/readiness probe for PaaS (returns 200 when DB is reachable)."""
    try:
        await db.execute(text("SELECT 1"))
        return JSONResponse(status_code=200, content={"status": "ok", "db": "ok"})
    except Exception as exc:
        logger.warning("healthz DB check failed: %s", exc)
        return JSONResponse(status_code=503, content={"status": "error", "db": "error"})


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
    # Keep platform health checks independent of transient third-party routing outages.
    healthy = db_ok
    payload = {
        "status": "ok" if healthy and osrm_ok else "degraded",
        "db": "ok" if db_ok else "error",
        "osrm": "ok" if osrm_ok else "error",
    }
    return JSONResponse(status_code=200 if db_ok else 503, content=payload)
