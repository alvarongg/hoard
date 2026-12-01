"""Wipe the whole collection: admin only, phrase + sum + backup, keeps catalogs."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_backup_service, get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.image import ItemImage
from api.models.user import User
from api.models.wishlist import WishlistItem
from api.routes import collection_wipe as wipe_routes
from api.routes.auth import reset_throttle
from api.schemas.backup import BackupInfo
from api.services.collection_wipe_service import CONFIRM_PHRASE, reset_challenges
from core.database import get_async_session
from core.exceptions import NotFoundError, ToolUnavailableError
from core.security import hash_password
from main import app

pytestmark = pytest.mark.real_auth

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


BACKUP_NAME = "hoard-backup-test.tar.gz"


class _FakeBackups:
    """Stands in for BackupService: writes a small archive into ``directory``."""

    def __init__(self, directory: Path, fail: bool = False, existing: bool = False) -> None:
        self.dir = directory
        self.fail = fail
        self.calls = 0
        self.existing = existing

    def list(self) -> list[BackupInfo]:
        if not self.existing:
            return []
        return [BackupInfo(id="old.tar.gz", filename="old.tar.gz",
                           created_at=datetime.now(UTC), size_bytes=1, trigger="manual")]

    async def create(self, trigger: str = "manual") -> BackupInfo:
        self.calls += 1
        if self.fail:
            raise ToolUnavailableError("pg_dump is not available")
        (self.dir / BACKUP_NAME).write_bytes(b"backup-bytes")
        return BackupInfo(id=BACKUP_NAME, filename=BACKUP_NAME,
                          created_at=datetime.now(UTC), size_bytes=12, trigger=trigger)

    def get_path(self, backup_id: str) -> Path:
        path = self.dir / backup_id
        if not path.exists():
            raise NotFoundError(f"Backup '{backup_id}' not found")
        return path


@pytest.fixture()
async def setup(tmp_path, monkeypatch):
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    reset_throttle()
    reset_challenges()
    photo = tmp_path / "item1" / "a.jpg"
    photo.parent.mkdir(parents=True)
    photo.write_bytes(b"x")
    outside = tmp_path.parent / "outside-keep.txt"
    outside.write_text("keep")
    monkeypatch.setattr(
        wipe_routes, "get_settings", lambda: type("S", (), {"UPLOAD_DIR": str(tmp_path)})()
    )
    async with _Session() as s:
        s.add_all([
            User(username="root", password_hash=hash_password("rootpass1"), role="admin"),
            User(username="bob", password_hash=hash_password("bobpass12"), role="user"),
        ])
        mc = MainCategory(id=str(uuid4()), name="M", slug="m")
        s.add(mc)
        await s.flush()
        sc = SubCategory(id=str(uuid4()), main_category_id=mc.id, name="S", slug="s")
        s.add(sc)
        await s.flush()
        cat = Catalog(id=str(uuid4()), sub_category_id=sc.id, name="GB")
        s.add(cat)
        await s.flush()
        ci = CatalogItem(id=str(uuid4()), catalog_id=cat.id, title="Tetris")
        col = Collection(id=str(uuid4()), name="Mi GB", collection_type="multi_category")
        s.add_all([ci, col])
        await s.flush()
        item = CollectionItem(
            id=str(uuid4()), collection_id=col.id, catalog_item_id=ci.id, condition="good"
        )
        s.add(item)
        await s.flush()
        s.add_all([
            ItemImage(id=str(uuid4()), collection_item_id=item.id,
                      file_path="item1/a.jpg", file_name="a.jpg"),
            ItemImage(id=str(uuid4()), collection_item_id=item.id,
                      file_path="../outside-keep.txt", file_name="x"),
            WishlistItem(id=str(uuid4()), collection_id=col.id, catalog_item_id=ci.id),
        ])
        await s.commit()
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    yield {"photo": photo, "outside": outside, "backups": backups_dir}
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _client(backups: _FakeBackups) -> AsyncClient:
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    app.dependency_overrides[get_backup_service] = lambda: backups
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def _login(client: AsyncClient, user: str, pw: str) -> None:
    assert (await client.post("/api/auth/login", json={"username": user, "password": pw})).status_code == 200


async def _count(model) -> int:
    async with _Session() as s:
        return (await s.execute(select(func.count()).select_from(model))).scalar_one()


async def _confirm(client: AsyncClient) -> tuple[dict, dict]:
    ch = (await client.post("/api/admin/collection-wipe/challenge")).json()
    body = {"challenge_id": ch["challenge_id"], "answer": ch["a"] + ch["b"],
            "phrase": "borrar mi coleccion"}
    return ch, body


async def test_non_admin_is_refused(setup) -> None:
    async with await _client(_FakeBackups(setup["backups"])) as client:
        await _login(client, "bob", "bobpass12")
        assert (await client.post("/api/admin/collection-wipe/challenge")).status_code == 403
        body = {"challenge_id": "x", "answer": 1, "phrase": "x"}
        assert (await client.post("/api/admin/collection-wipe/backup", json=body)).status_code == 403
        assert (await client.post("/api/admin/collection-wipe", json=body)).status_code == 403
        r = await client.get("/api/admin/collection-wipe/backup/x/download")
        assert r.status_code == 403
    app.dependency_overrides.clear()


async def test_full_flow_backup_download_then_wipe(setup) -> None:
    backups = _FakeBackups(setup["backups"])
    async with await _client(backups) as client:
        await _login(client, "root", "rootpass1")
        ch, body = await _confirm(client)
        assert ch["phrase"] == CONFIRM_PHRASE
        assert ch["latest_backup"] is None  # no backup existed
        assert ch["counts"] == {
            "collections": 1, "items": 1, "wishlist": 1, "photos": 2, "price_watches": 0,
        }
        made = await client.post("/api/admin/collection-wipe/backup", json=body)
        assert made.status_code == 200, made.text
        assert made.json()["backup"]["filename"] == BACKUP_NAME
        dl = await client.get(made.json()["download_url"])
        assert dl.status_code == 200 and dl.content == b"backup-bytes"
        assert BACKUP_NAME in dl.headers["content-disposition"]
        r = await client.post("/api/admin/collection-wipe", json=body)
        assert r.status_code == 200, r.text
        assert r.json()["backup"] == BACKUP_NAME and r.json()["deleted"]["items"] == 1
    app.dependency_overrides.clear()
    assert backups.calls == 1  # one backup, made at the backup step
    assert await _count(Collection) == 0
    assert await _count(CollectionItem) == 0
    assert await _count(WishlistItem) == 0
    assert await _count(ItemImage) == 0
    assert await _count(CatalogItem) == 1 and await _count(User) == 2
    assert not setup["photo"].exists()
    assert setup["outside"].exists()  # path outside UPLOAD_DIR is never touched


async def test_challenge_reports_existing_backup(setup) -> None:
    async with await _client(_FakeBackups(setup["backups"], existing=True)) as client:
        await _login(client, "root", "rootpass1")
        ch, _ = await _confirm(client)
        assert ch["latest_backup"]["filename"] == "old.tar.gz"
    app.dependency_overrides.clear()


@pytest.mark.parametrize("missing", ["backup", "download", "file"])
async def test_wipe_needs_a_downloaded_backup(setup, missing) -> None:
    backups = _FakeBackups(setup["backups"])
    async with await _client(backups) as client:
        await _login(client, "root", "rootpass1")
        _, body = await _confirm(client)
        if missing != "backup":
            made = (await client.post("/api/admin/collection-wipe/backup", json=body)).json()
            if missing == "file":
                assert (await client.get(made["download_url"])).status_code == 200
                (setup["backups"] / BACKUP_NAME).unlink()
        r = await client.post("/api/admin/collection-wipe", json=body)
        assert r.status_code == 400
    app.dependency_overrides.clear()
    assert await _count(CollectionItem) == 1


async def test_download_of_unknown_challenge_is_404(setup) -> None:
    async with await _client(_FakeBackups(setup["backups"])) as client:
        await _login(client, "root", "rootpass1")
        r = await client.get("/api/admin/collection-wipe/backup/nope/download")
        assert r.status_code == 404
    app.dependency_overrides.clear()


@pytest.mark.parametrize("mistake", ["phrase", "sum", "reuse", "unknown"])
async def test_wrong_confirmation_deletes_nothing(setup, mistake) -> None:
    backups = _FakeBackups(setup["backups"])
    async with await _client(backups) as client:
        await _login(client, "root", "rootpass1")
        _, body = await _confirm(client)
        if mistake == "phrase":
            body["phrase"] = "BORRAR"
        elif mistake == "sum":
            body["answer"] += 1
        elif mistake == "unknown":
            body["challenge_id"] = "nope"
        else:  # a failed attempt burns the challenge; the correct retry with it fails too
            bad = {**body, "answer": body["answer"] + 1}
            assert (await client.post("/api/admin/collection-wipe/backup", json=bad)).status_code == 400
        r = await client.post("/api/admin/collection-wipe/backup", json=body)
        assert r.status_code == 400
        assert (await client.post("/api/admin/collection-wipe", json=body)).status_code == 400
    app.dependency_overrides.clear()
    assert backups.calls == 0
    assert await _count(CollectionItem) == 1


async def test_backup_failure_deletes_nothing(setup) -> None:
    backups = _FakeBackups(setup["backups"], fail=True)
    async with await _client(backups) as client:
        await _login(client, "root", "rootpass1")
        _, body = await _confirm(client)
        assert (await client.post("/api/admin/collection-wipe/backup", json=body)).status_code == 503
        assert (await client.post("/api/admin/collection-wipe", json=body)).status_code == 400
    app.dependency_overrides.clear()
    assert await _count(CollectionItem) == 1
