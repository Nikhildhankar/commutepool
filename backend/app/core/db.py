from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all ORM models."""


_db_url = settings.database_url
_connect_args: dict = {}
if _db_url.startswith("postgresql+asyncpg://"):
    _db_url = _db_url.replace("sslmode=require", "ssl=require").replace(
        "&channel_binding=require", ""
    )
    _connect_args = {"statement_cache_size": 0}

engine = create_async_engine(_db_url, pool_pre_ping=True, connect_args=_connect_args)
async_session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Yield an async database session."""
    async with async_session_factory() as session:
        yield session
