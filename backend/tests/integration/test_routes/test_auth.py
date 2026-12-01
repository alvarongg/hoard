"""Auth, users and API tokens (real authentication, no fake admin)."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.user import User
from api.routes.auth import reset_throttle
from core.database import get_async_session
from core.security import (
    create_session_token,
    hash_password,
    read_session_token,
    verify_password,
)
from main import app

pytestmark = pytest.mark.real_auth

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    reset_throttle()
    async with _Session() as s:
        s.add(User(username="root", password_hash=hash_password("rootpass1"), role="admin"))
        s.add(User(username="bob", password_hash=hash_password("bobpass12"), role="user"))
        await s.commit()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _login(client: AsyncClient, user: str, pw: str):
    return await client.post("/api/auth/login", json={"username": user, "password": pw})


def test_password_hash_roundtrip() -> None:
    h = hash_password("s3cret-pass")
    assert verify_password("s3cret-pass", h)
    assert not verify_password("other", h)
    assert not verify_password("x", "garbage")


def test_session_token_expiry_and_tamper() -> None:
    tok = create_session_token("u1", "k")
    assert read_session_token(tok, "k") == "u1"
    assert read_session_token(tok, "other") is None
    assert read_session_token(create_session_token("u1", "k", ttl=-5), "k") is None
    assert read_session_token(tok[:-2] + "xx", "k") is None


async def test_protected_routes_require_login(client: AsyncClient) -> None:
    assert (await client.get("/api/collections")).status_code == 401
    assert (await client.get("/health")).status_code == 200


async def test_login_sets_cookie_and_allows_access(client: AsyncClient) -> None:
    r = await _login(client, "root", "rootpass1")
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert "httponly" in r.headers["set-cookie"].lower()
    assert (await client.get("/api/auth/me")).json()["username"] == "root"
    assert (await client.get("/api/collections")).status_code == 200


async def test_bad_login_and_throttle(client: AsyncClient) -> None:
    for _ in range(5):
        assert (await _login(client, "root", "nope")).status_code == 401
    assert (await _login(client, "root", "rootpass1")).status_code == 429


async def test_logout_clears_session(client: AsyncClient) -> None:
    await _login(client, "root", "rootpass1")
    assert (await client.post("/api/auth/logout")).status_code == 204
    client.cookies.clear()
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_users_admin_only(client: AsyncClient) -> None:
    await _login(client, "bob", "bobpass12")
    assert (await client.get("/api/users")).status_code == 403
    client.cookies.clear()
    await _login(client, "root", "rootpass1")
    created = await client.post(
        "/api/users", json={"username": "ana", "password": "anapass12", "role": "user"}
    )
    assert created.status_code == 201
    dup = await client.post("/api/users", json={"username": "ana", "password": "anapass12"})
    assert dup.status_code == 409
    assert len((await client.get("/api/users")).json()) == 3


async def test_cannot_remove_last_admin_or_self(client: AsyncClient) -> None:
    await _login(client, "root", "rootpass1")
    users = (await client.get("/api/users")).json()
    root = next(u for u in users if u["username"] == "root")
    assert (await client.delete(f"/api/users/{root['id']}")).status_code == 400
    r = await client.put(f"/api/users/{root['id']}", json={"role": "user"})
    assert r.status_code == 400


async def test_change_password(client: AsyncClient) -> None:
    await _login(client, "bob", "bobpass12")
    bad = await client.post(
        "/api/auth/change-password",
        json={"current_password": "wrong", "new_password": "newpass123"},
    )
    assert bad.status_code == 400
    ok = await client.post(
        "/api/auth/change-password",
        json={"current_password": "bobpass12", "new_password": "newpass123"},
    )
    assert ok.status_code == 204
    client.cookies.clear()
    assert (await _login(client, "bob", "newpass123")).status_code == 200


async def test_extension_token_scope(client: AsyncClient) -> None:
    await _login(client, "root", "rootpass1")
    created = await client.post("/api/auth/tokens", json={"name": "chrome", "scope": "extension"})
    assert created.status_code == 201
    plain = created.json()["token"]
    assert plain.startswith("hoard_")
    listed = (await client.get("/api/auth/tokens")).json()
    assert listed[0]["token_prefix"] == plain[:12] and "token" not in listed[0]

    client.cookies.clear()
    h = {"Authorization": f"Bearer {plain}"}
    assert (await client.get("/api/auth/me", headers=h)).status_code == 200
    assert (await client.get("/api/collections", headers=h)).status_code == 403
    assert (await client.get("/api/price-watches", headers=h)).status_code == 403
    ping = await client.get("/api/extension/ping", headers=h)
    assert ping.status_code == 200 and ping.json()["user"] == "root"

    client.cookies.clear()
    await _login(client, "root", "rootpass1")
    assert (await client.delete(f"/api/auth/tokens/{created.json()['id']}")).status_code == 204
    client.cookies.clear()
    assert (await client.get("/api/auth/me", headers=h)).status_code == 401


async def test_api_scope_token_has_full_access(client: AsyncClient) -> None:
    await _login(client, "root", "rootpass1")
    plain = (await client.post("/api/auth/tokens", json={"name": "cli", "scope": "api"})).json()[
        "token"
    ]
    client.cookies.clear()
    r = await client.get("/api/collections", headers={"Authorization": f"Bearer {plain}"})
    assert r.status_code == 200


async def test_backups_are_admin_only(client: AsyncClient) -> None:
    await _login(client, "bob", "bobpass12")
    assert (await client.get("/api/backups")).status_code == 403
    assert (await client.post("/api/backups")).status_code == 403
