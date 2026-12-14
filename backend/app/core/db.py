from collections.abc import AsyncIterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all ORM models."""


def _build_async_engine_args(raw_url: str) -> tuple[str, dict]:
    parts = urlsplit(raw_url)
    query_items = dict(parse_qsl(parts.query, keep_blank_values=True))
    wants_ssl = (
        "neon.tech" in parts.netloc
        or query_items.get("ssl") in {"require", "true", "1"}
        or query_items.get("sslmode") in {"require", "verify-ca", "verify-full"}
    )
    for key in ("ssl", "sslmode", "channel_binding"):
        query_items.pop(key, None)
    clean_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment)
    )
    connect_args: dict = {}
    if raw_url.startswith("postgresql+asyncpg://"):
        connect_args["statement_cache_size"] = 0
        if wants_ssl:
            connect_args["ssl"] = "require"
    elif raw_url.startswith("postgresql+psycopg://") and wants_ssl:
        connect_args["sslmode"] = "require"
    return clean_url, connect_args


_db_url, _connect_args = _build_async_engine_args(settings.database_url)
engine = create_async_engine(_db_url, pool_pre_ping=True, connect_args=_connect_args)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Yield an async database session."""
    async with async_session_factory() as session:
        yield session
