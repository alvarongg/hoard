from __future__ import annotations

import stat
from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.user import User
from core.bootstrap import ensure_admin, ensure_schema
from core.security import verify_password

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


@pytest.fixture()
async def session() -> AsyncGenerator[AsyncSession, None]:
    await ensure_schema(_engine)  # also proves create_all works for every model
    async with _Session() as s:
        yield s
    await _engine.dispose()


async def test_admin_from_env_password(session, monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("ADMIN_PASSWORD", "from-env-pass")
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    assert await ensure_admin(session) == "env"
    user = (await session.execute(select(User))).scalar_one()
    assert user.role == "admin" and not user.must_change_password
    assert verify_password("from-env-pass", user.password_hash)
    assert await ensure_admin(session) is None  # idempotent
    assert not (tmp_path / "initial_admin_password.txt").exists()


async def test_admin_generated_password_goes_to_private_file(
    session, monkeypatch, tmp_path
) -> None:
    monkeypatch.setenv("ADMIN_PASSWORD", "")
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    path = await ensure_admin(session)
    assert path == str(tmp_path / "initial_admin_password.txt")
    mode = stat.S_IMODE((tmp_path / "initial_admin_password.txt").stat().st_mode)
    assert mode == 0o600
    password = (tmp_path / "initial_admin_password.txt").read_text().split("password: ")[1].strip()
    user = (await session.execute(select(User))).scalar_one()
    assert user.must_change_password and verify_password(password, user.password_hash)
