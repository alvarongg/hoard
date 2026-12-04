"""scripts/create_viewer_user.py: idempotent create/rotate/delete of the QA viewer."""

from __future__ import annotations

import importlib.util
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

import core.database as core_database
from api.models.base import Base
from api.models.user import User
from core.security import verify_password

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "create_viewer_user.py"


def _load():  # type: ignore[no-untyped-def]
    spec = importlib.util.spec_from_file_location("create_viewer_user", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
async def factory(monkeypatch: pytest.MonkeyPatch) -> AsyncGenerator[async_sessionmaker, None]:
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:", poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    monkeypatch.setattr(core_database, "async_session_factory", maker)
    yield maker
    await engine.dispose()


async def _user(maker: async_sessionmaker) -> User | None:
    async with maker() as s:
        return (await s.execute(select(User).where(User.username == "qa-viewer"))).scalar_one_or_none()


async def test_create_makes_viewer_with_random_password(factory) -> None:  # type: ignore[no-untyped-def]
    module = _load()
    password = await module._upsert()
    user = await _user(factory)
    assert user is not None and user.role == "viewer" and not user.must_change_password
    assert verify_password(password, user.password_hash)
    assert len(password) >= 24


async def test_create_is_idempotent_and_rotates_password(factory) -> None:  # type: ignore[no-untyped-def]
    module = _load()
    first = await module._upsert()
    second = await module._upsert()
    assert first != second
    async with factory() as s:
        count = len((await s.execute(select(User))).scalars().all())
    assert count == 1
    user = await _user(factory)
    assert verify_password(second, user.password_hash)


async def test_delete_removes_user_and_tolerates_absence(factory) -> None:  # type: ignore[no-untyped-def]
    module = _load()
    await module._upsert()
    await module._delete()
    assert await _user(factory) is None
    await module._delete()
