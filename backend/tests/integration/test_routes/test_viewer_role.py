"""Read-only ``viewer`` role: write matrix, allow-list and GET side-effect audit."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.auth import VIEWER_WRITE_ALLOWLIST, get_current_user
from api.dependencies import get_db
from api.models.base import Base
from api.models.user import User
from api.routes.auth import reset_throttle
from core.database import get_async_session
from core.security import hash_password
from main import app

pytestmark = pytest.mark.real_auth

_UUID = "00000000-0000-0000-0000-0000000000aa"
_PATH_PARAMS = {"fmt": "png", "kind": "collection", "entity_type": "collection"}
_WRITE_VERBS = ("INSERT", "UPDATE", "DELETE")
_METHODS = ("get", "post", "put", "patch", "delete")
_PUBLIC_WRITES = {("POST", "/api/auth/login"), ("POST", "/api/auth/logout")}

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
_write_statements: list[str] = []


@event.listens_for(_engine.sync_engine, "before_cursor_execute")
def _record_writes(_c, _cur, statement, *_args) -> None:  # type: ignore[no-untyped-def]
    if statement.lstrip().upper().startswith(_WRITE_VERBS):
        _write_statements.append(statement)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
async def viewer_client() -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    app.dependency_overrides.pop(get_current_user, None)  # drop an admin override leaked by others
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    reset_throttle()
    async with _Session() as s:
        s.add(User(username="qa", password_hash=hash_password("viewerpass1"), role="viewer"))
        s.add(User(username="root", password_hash=hash_password("rootpass1"), role="admin"))
        await s.commit()
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


def _fill(path: str) -> str:
    out = path
    for name in {seg[1:-1] for seg in path.replace(".", "/").split("/") if seg.startswith("{")}:
        out = out.replace("{" + name + "}", _PATH_PARAMS.get(name, _UUID))
    return out


def _operations(methods: tuple[str, ...]) -> list[tuple[str, str]]:
    ops = []
    for path, item in sorted(app.openapi()["paths"].items()):
        for method in methods:
            if method in item:
                ops.append((method.upper(), path))
    return ops


async def _login(client: AsyncClient, user: str, pw: str) -> None:
    r = await client.post("/api/auth/login", json={"username": user, "password": pw})
    assert r.status_code == 200


async def test_viewer_blocked_on_every_non_get_route(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    allowed = set(VIEWER_WRITE_ALLOWLIST) | _PUBLIC_WRITES
    writes = _operations(("post", "put", "patch", "delete"))
    assert len(writes) > 100  # guard against the introspection silently finding nothing
    leaks = []
    for method, path in writes:
        if (method, path) in allowed:
            continue
        r = await viewer_client.request(method, _fill(path), json={})
        if r.status_code != 403:
            leaks.append((method, path, r.status_code))
    assert leaks == []


async def test_viewer_allowlist_is_short_and_explicit() -> None:
    assert VIEWER_WRITE_ALLOWLIST == {("POST", "/api/auth/change-password")}


async def test_viewer_can_change_own_password(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    r = await viewer_client.post(
        "/api/auth/change-password",
        json={"current_password": "viewerpass1", "new_password": "another-pass-9"},
    )
    assert r.status_code == 204


async def test_viewer_403_message_is_clear(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    r = await viewer_client.post("/api/collections", json={"name": "x"})
    assert r.status_code == 403
    assert "Read-only" in r.json()["detail"]


async def test_viewer_cannot_use_admin_endpoints(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    assert (await viewer_client.get("/api/users")).status_code == 403
    assert (await viewer_client.get("/api/backups")).status_code == 403


async def test_viewer_can_read(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    assert (await viewer_client.get("/api/collections")).status_code == 200
    me = await viewer_client.get("/api/auth/me")
    assert me.json()["role"] == "viewer"


async def test_no_get_route_writes_to_the_database(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "qa", "viewerpass1")
    _write_statements.clear()
    for _, path in _operations(("get",)):
        await viewer_client.get(_fill(path))
    assert _write_statements == []


async def test_admin_can_create_and_demote_to_viewer(viewer_client: AsyncClient) -> None:
    await _login(viewer_client, "root", "rootpass1")
    created = await viewer_client.post(
        "/api/users", json={"username": "ana", "password": "anapass12", "role": "viewer"}
    )
    assert created.status_code == 201 and created.json()["role"] == "viewer"
    users = (await viewer_client.get("/api/users")).json()
    root = next(u for u in users if u["username"] == "root")
    assert (
        await viewer_client.put(f"/api/users/{root['id']}", json={"role": "viewer"})
    ).status_code == 400
