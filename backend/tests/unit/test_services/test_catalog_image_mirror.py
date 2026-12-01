"""Offline image mirror: Pillow processing, queue, retries, disk guard, SSRF guard."""

from __future__ import annotations

import asyncio
import io
from collections.abc import AsyncGenerator
from pathlib import Path

import httpx
import pytest
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.models.catalog_image import CatalogImage
from api.services import catalog_image_service as cis
from api.services.catalog_image_service import (
    CatalogImageService,
    ImageMirrorRunner,
    process_image,
    relative_path,
    url_hash,
)
from api.services.catalog_import_service import CatalogImportService
from core.config import get_settings
from core.exceptions import FileValidationError, ToolUnavailableError
from tests.catalog_v2 import envelope, png_bytes

URL = "https://img.example.test/a.png"
_real_sleep = asyncio.sleep


async def _no_sleep(_seconds: float) -> None:
    await _real_sleep(0)


@pytest.fixture(autouse=True)
def _fast_settings(monkeypatch) -> None:
    monkeypatch.setenv("IMAGE_MIRROR_DELAY_SECONDS", "0")
    monkeypatch.setenv("IMAGE_MIRROR_WORKERS", "2")
    monkeypatch.setenv("IMAGE_MIRROR_MAX_ATTEMPTS", "2")
    monkeypatch.setenv("IMAGE_MIRROR_MIN_FREE_GB", "0")
    monkeypatch.setattr(cis.asyncio, "sleep", _no_sleep)


@pytest.fixture()
async def factory() -> AsyncGenerator[async_sessionmaker, None]:
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:", poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    await engine.dispose()


def _client_factory(handler):
    return lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def _load(factory, items=None) -> None:
    async with factory() as s:
        await CatalogImportService(s).execute(envelope(items=items), is_official=True)


async def _run(factory, tmp_path: Path, handler, **kw) -> ImageMirrorRunner:
    runner = ImageMirrorRunner()
    await runner.start(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=_client_factory(handler), host_check=lambda h: True, **kw,
    )
    await runner.wait()
    return runner


# -- pure helpers -------------------------------------------------------


def test_process_image_resizes_to_800_and_encodes_webp() -> None:
    webp, w, h = process_image(png_bytes(size=(1600, 400)))
    assert (w, h) == (800, 200)
    with Image.open(io.BytesIO(webp)) as img:
        assert img.format == "WEBP" and img.size == (800, 200)


def test_process_image_keeps_small_images_and_alpha() -> None:
    out = io.BytesIO()
    Image.new("RGBA", (50, 40), (1, 2, 3, 0)).save(out, format="PNG")
    webp, w, h = process_image(out.getvalue())
    assert (w, h) == (50, 40)
    with Image.open(io.BytesIO(webp)) as img:
        assert img.mode == "RGBA"
    palette = io.BytesIO()
    Image.new("P", (10, 10)).save(palette, format="GIF")
    assert process_image(palette.getvalue())[1] == 10


def test_process_image_rejects_garbage() -> None:
    with pytest.raises(FileValidationError):
        process_image(b"<html>not an image</html>")


def test_paths_are_deterministic_and_sharded() -> None:
    digest = url_hash(URL)
    assert relative_path(digest) == f"catalog/{digest[:2]}/{digest}.webp"
    assert cis.local_url_for(digest).startswith("/uploads/catalog/")
    assert cis.is_local_url("/uploads/x") and not cis.is_local_url("https://x")


# -- queue + mirror -----------------------------------------------------


async def test_mirror_downloads_dedupes_and_is_resumable(factory, tmp_path: Path) -> None:
    await _load(factory)
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        return httpx.Response(200, content=png_bytes())

    runner = await _run(factory, tmp_path, handler)
    assert runner.state["succeeded"] == 3 and runner.state["failed"] == 0
    assert len(calls) == len(set(calls)) == 3
    async with factory() as s:
        svc = CatalogImageService(s, str(tmp_path))
        stats = await svc.stats()
        assert (stats["total"], stats["done"], stats["pending"]) == (3, 3, 0)
        local = await svc.local_urls(
            ["https://img.example.test/tetris-na.png", "https://nope.test/x.png"]
        )
        assert list(local) == ["https://img.example.test/tetris-na.png"]
    calls.clear()
    await _run(factory, tmp_path, handler)
    assert calls == []


async def test_permanent_failures_are_recorded_and_retryable(factory, tmp_path: Path) -> None:
    await _load(factory)
    fail = {"on": True}

    def handler(request: httpx.Request) -> httpx.Response:
        if fail["on"] and request.url.path.endswith("tetris-pal.png"):
            return httpx.Response(404)
        if request.url.path.endswith("tetris-na-back.png"):
            return httpx.Response(200, content=b"<html>not an image</html>")
        return httpx.Response(200, content=png_bytes())

    runner = await _run(factory, tmp_path, handler)
    # 404 = the source has no picture: skipped ("missing"), not a failure
    assert (runner.state["failed"], runner.state["missing"]) == (1, 1)
    async with factory() as s:
        svc = CatalogImageService(s, str(tmp_path))
        fails = await svc.failures()
        assert [f["url"].rsplit("/", 1)[1] for f in fails] == ["tetris-na-back.png"]
        stats = await svc.stats()
        assert (stats["failed"], stats["missing"], stats["done"]) == (1, 1, 1)
    fail["on"] = False
    runner = await _run(factory, tmp_path, handler, retry_failed=True)
    assert runner.state["succeeded"] == 0 and runner.state["failed"] == 1
    async with factory() as s:
        stats = await CatalogImageService(s, str(tmp_path)).stats()
        assert (stats["done"], stats["failed"], stats["missing"]) == (1, 1, 1)


async def test_transient_errors_are_retried(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if attempts["n"] == 1:
            return httpx.Response(503)
        return httpx.Response(200, content=png_bytes())

    runner = await _run(factory, tmp_path, handler)
    assert attempts["n"] == 2 and runner.state["succeeded"] == 1


async def test_redirects_are_followed_but_limited(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/a.png":
            return httpx.Response(302, headers={"location": "/real.png"})
        return httpx.Response(200, content=png_bytes())

    assert (await _run(factory, tmp_path, handler)).state["succeeded"] == 1

    loop_url = "https://img.example.test/loop.png"
    await _load(factory, items=[{"external_id": "y", "title": "Y", "cover_image_url": loop_url}])

    def looping(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "/loop.png"})

    runner = await _run(factory, tmp_path, looping)
    assert runner.state["failed"] == 1


async def test_private_hosts_are_blocked(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X",
                                 "cover_image_url": "http://10.0.0.5/private/a.png"}])
    runner = ImageMirrorRunner()
    await runner.start(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=_client_factory(lambda r: httpx.Response(200, content=png_bytes())),
    )
    await runner.wait()
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalar_one()
        assert row.status == "failed" and "not a public address" in row.error
    assert cis._host_is_public("127.0.0.1") is False
    assert cis._host_is_public("10.1.2.3") is False
    with pytest.raises(cis._DnsError):
        cis._host_is_public("nonexistent.invalid")


async def test_git_symlink_text_files_are_followed(factory, tmp_path: Path) -> None:
    url = "https://img.example.test/dir/Named_Boxarts/Alias%20%28USA%29.png"
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": url}])
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("Alias%20%28USA%29.png") or "Alias" in request.url.path:
            return httpx.Response(200, content=b"Real Name (USA).png")
        return httpx.Response(200, content=png_bytes())

    runner = await _run(factory, tmp_path, handler)
    assert runner.state["succeeded"] == 1
    assert any("Real Name (USA).png" in p for p in seen)


async def test_concurrent_starts_do_not_duplicate_the_queue(factory, tmp_path: Path) -> None:
    await _load(factory)
    runner = ImageMirrorRunner()
    kwargs = dict(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=_client_factory(lambda r: httpx.Response(200, content=png_bytes())),
        host_check=lambda h: True,
    )
    await asyncio.gather(runner.start(**kwargs), runner.start(**kwargs), runner.start(**kwargs))
    await runner.wait()
    async with factory() as s:
        assert (await CatalogImageService(s, str(tmp_path)).stats())["total"] == 3


async def test_urls_added_while_running_are_picked_up(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "a", "title": "A",
                                 "cover_image_url": "https://img.example.test/a.png"}])
    gate = asyncio.Event()

    async def slow(request: httpx.Request) -> httpx.Response:
        await gate.wait()
        return httpx.Response(200, content=png_bytes())

    runner = ImageMirrorRunner()
    kwargs = dict(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=lambda: httpx.AsyncClient(transport=httpx.MockTransport(slow)),
        host_check=lambda h: True,
    )
    await runner.start(**kwargs)
    # a second catalog is loaded while the first download is still in flight
    await _load(factory, items=[{"external_id": "b", "title": "B",
                                 "cover_image_url": "https://img.example.test/b.png"}])
    await runner.start(**kwargs)
    gate.set()
    await runner.wait()
    async with factory() as s:
        stats = await CatalogImageService(s, str(tmp_path)).stats()
    assert (stats["total"], stats["done"], stats["pending"]) == (2, 2, 0)


async def test_dns_outage_is_retried_not_recorded_as_blocked_host(
    factory, tmp_path: Path
) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    calls = {"n": 0}

    def flaky(host: str) -> bool:
        calls["n"] += 1
        if calls["n"] == 1:
            raise cis._DnsError("offline")
        return True

    runner = ImageMirrorRunner()
    await runner.start(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=_client_factory(lambda r: httpx.Response(200, content=png_bytes())),
        host_check=flaky,
    )
    await runner.wait()
    assert runner.state["succeeded"] == 1 and calls["n"] == 2


async def test_non_http_urls_are_not_queued(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X",
                                 "cover_image_url": "ftp://a/b.png"}])
    async with factory() as s:
        assert await CatalogImageService(s, str(tmp_path)).enqueue() == 0


async def test_refuses_to_start_when_disk_would_fall_below_floor(
    factory, tmp_path: Path, monkeypatch
) -> None:
    await _load(factory)
    monkeypatch.setenv("IMAGE_MIRROR_MIN_FREE_GB", "999999999")
    with pytest.raises(ToolUnavailableError, match="Not enough disk space"):
        await ImageMirrorRunner().start(
            session_factory=factory, upload_dir=str(tmp_path),
            client_factory=_client_factory(lambda r: httpx.Response(200)),
        )


async def test_stop_halts_the_job(factory, tmp_path: Path) -> None:
    await _load(factory)
    runner = ImageMirrorRunner()
    await runner.start(
        session_factory=factory, upload_dir=str(tmp_path),
        client_factory=_client_factory(lambda r: httpx.Response(200, content=png_bytes())),
        host_check=lambda h: True,
    )
    runner.stop()
    await runner.wait()
    assert runner.status()["running"] is False


async def test_manual_upload_is_stored_and_counted(factory, tmp_path: Path) -> None:
    async with factory() as s:
        svc = CatalogImageService(s, str(tmp_path))
        stored = await svc.store_upload(png_bytes())
        await s.commit()
        again = await svc.store_upload(png_bytes())
        assert stored["url"] == again["url"] and stored["width"] == 800
        assert (tmp_path / stored["url"].removeprefix("/uploads/")).is_file()
        assert (await svc.stats())["done"] == 1
        with pytest.raises(FileValidationError):
            await svc.store_upload(b"x" * 10)


def test_settings_defaults() -> None:
    s = get_settings()
    assert s.IMAGE_MIRROR_ALLOW_PRIVATE is False


# -- R1: rate limits, reasons, automatic retries --------------------------


async def test_429_is_retried_later_not_failed_and_honours_retry_after(
    factory, tmp_path: Path
) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(429, headers={"Retry-After": "900"})

    runner = await _run(factory, tmp_path, handler)
    assert calls["n"] == 1  # rate limited: not hammered inside the same run
    assert runner.state["failed"] == 0 and runner.state["retry_later"] == 1
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalars().one()
        assert row.status == "pending" and row.error_kind == "rate_limited"
        assert row.retry_at is not None
        waited = (row.retry_at - cis.datetime.now(cis.UTC).replace(tzinfo=None)).total_seconds()
        assert 800 < waited <= 905  # Retry-After wins over the 120 s base backoff
        stats = await CatalogImageService(s, str(tmp_path)).stats()
        assert stats["retrying"] == 1 and stats["reasons"]["pending"]["rate_limited"] == 1
        assert await CatalogImageService(s, str(tmp_path)).has_due_pending() is False
        # once the wait is over it is due again and succeeds
        row.retry_at = cis.datetime.now(cis.UTC).replace(tzinfo=None) - cis.timedelta(seconds=1)
        await s.commit()
        assert await CatalogImageService(s, str(tmp_path)).has_due_pending() is True
    runner = await _run(
        factory, tmp_path, lambda r: httpx.Response(200, content=png_bytes())
    )
    assert runner.state["succeeded"] == 1


async def test_transient_gives_up_after_max_retries(factory, tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("IMAGE_MIRROR_RETRY_MAX", "2")
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    handler = lambda r: httpx.Response(429)  # noqa: E731
    await _run(factory, tmp_path, handler)
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalars().one()
        row.retry_at = None
        await s.commit()
    await _run(factory, tmp_path, handler)
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalars().one()
        assert row.status == "failed" and row.error_kind == "rate_limited"


async def test_old_429_failures_are_requeued(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    async with factory() as s:
        await CatalogImageService(s, str(tmp_path)).enqueue()
        row = (await s.execute(select(CatalogImage))).scalars().one()
        row.status, row.error = "failed", "_TransientError: HTTP 429"
        await s.commit()
        assert await CatalogImageService(s, str(tmp_path)).requeue_transient_failures() == 1
        await s.refresh(row)
        assert row.status == "pending"


@pytest.mark.parametrize(
    ("body", "kind"),
    [
        (b"<!DOCTYPE html><html><body>nope</body></html>", "html"),
        (b"version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 1\n", "lfs_pointer"),
        (b"../Named_Boxarts/Foo.txt", "symlink"),
        (b"not an image at all, but long enough " * 40, "not_image"),
    ],
)
async def test_invalid_bodies_get_a_clear_reason(factory, tmp_path: Path, body, kind) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    await _run(factory, tmp_path, lambda r: httpx.Response(200, content=body))
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalars().one()
        assert row.status == "failed" and row.error_kind == kind and row.error


async def test_svg_is_skipped_not_failed(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    svg = b'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>'
    runner = await _run(factory, tmp_path, lambda r: httpx.Response(200, content=svg))
    assert runner.state["failed"] == 0 and runner.state["missing"] == 1
    async with factory() as s:
        row = (await s.execute(select(CatalogImage))).scalars().one()
        assert row.status == "missing" and row.error_kind == "svg"


async def test_host_limiter_paces_and_pauses() -> None:
    lim = cis.HostLimiter()
    waits: list[float] = []

    async def fake_sleep(s: float) -> None:
        waits.append(s)

    real = cis.asyncio.sleep
    cis.asyncio.sleep = fake_sleep
    try:
        for _ in range(3):
            await lim.acquire(4.0)
        assert waits[0] == pytest.approx(0.25, abs=0.05)
        assert waits[1] == pytest.approx(0.5, abs=0.05)
        lim.penalize(30)
        await lim.acquire(4.0)
        assert waits[-1] > 29
    finally:
        cis.asyncio.sleep = real


def test_retry_after_parsing_and_backoff() -> None:
    assert cis.parse_retry_after("120") == 120
    assert cis.parse_retry_after("999999") == cis.MAX_RETRY_AFTER
    assert cis.parse_retry_after("garbage") is None
    assert cis.parse_retry_after(None) is None
    assert cis.backoff_seconds(1, 120) == 120
    assert cis.backoff_seconds(3, 120) == 480
    assert cis.backoff_seconds(30, 120) == cis.MAX_BACKOFF_SECONDS
    assert cis.backoff_seconds(1, 120, retry_after=900) == 900


async def test_new_urls_after_reimport_are_picked_up(factory, tmp_path: Path) -> None:
    await _load(factory, items=[{"external_id": "x", "title": "X", "cover_image_url": URL}])
    await _run(factory, tmp_path, lambda r: httpx.Response(200, content=png_bytes()))
    new_url = "https://img.example.test/new.png"
    await _load(
        factory,
        items=[{"external_id": "x", "title": "X", "cover_image_url": URL,
                "images": [{"url": URL, "type": "box_front"},
                           {"url": new_url, "type": "box_back"}]}],
    )
    async with factory() as s:
        assert await CatalogImageService(s, str(tmp_path)).enqueue() == 1
