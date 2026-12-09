"""Offline mirror of catalog images.

Every catalog image URL is downloaded once, resized (max 800 px) and stored as
WebP (q80) under ``UPLOAD_DIR/catalog/<h[:2]>/<h>.webp`` where ``h`` is the
sha256 of the *source URL* (so the path is deterministic and de-duplicated).
The state of each URL lives in ``catalog_images`` which makes the job
resumable: a restart simply continues with the ``pending`` rows.

Pieces:

* pure helpers (``url_hash``, ``process_image``) -- unit tested with Pillow;
* :class:`CatalogImageService` -- DB-backed queries (local URLs, stats, queue);
* :class:`ImageMirrorRunner` -- the asyncio background job (worker pool,
  polite delay, retries, disk guard).
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import io
import ipaddress
import logging
import os
import shutil
import socket
import time
import urllib.parse
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.catalog_image import (
    STATUS_DONE,
    STATUS_FAILED,
    STATUS_MISSING,
    STATUS_PENDING,
    CatalogImage,
)
from core.config import get_settings
from core.exceptions import FileValidationError, ToolUnavailableError, ValidationError
from core.offline import ensure_online, is_offline

logger = logging.getLogger(__name__)

MAX_DIMENSION = 800
WEBP_QUALITY = 80
MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_REDIRECTS = 3
USER_AGENT = "HoardCatalogMirror/1.0 (self-hosted collection manager)"
LOCAL_PREFIX = "/uploads/"


# ----------------------------------------------------------------------
# Pure helpers
# ----------------------------------------------------------------------


def url_hash(url: str) -> str:
    """sha256 hex digest of a source URL."""
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


def relative_path(digest: str) -> str:
    """Path of a mirrored file relative to ``UPLOAD_DIR``."""
    return f"catalog/{digest[:2]}/{digest}.webp"


def local_url_for(digest: str) -> str:
    """Public URL (served by nginx / StaticFiles) of a mirrored file."""
    return LOCAL_PREFIX + relative_path(digest)


def is_local_url(url: str | None) -> bool:
    return bool(url) and url.startswith(LOCAL_PREFIX)  # type: ignore[union-attr]


def process_image(data: bytes) -> tuple[bytes, int, int]:
    """Decode ``data``, shrink to ``MAX_DIMENSION`` and encode as WebP.

    Returns ``(webp_bytes, width, height)``.

    Raises:
        FileValidationError: If the bytes are not a decodable image.
    """
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.load()
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "RGBA"):
                has_alpha = "transparency" in img.info or img.mode in ("LA", "PA")
                img = img.convert("RGBA" if has_alpha else "RGB")
            img.thumbnail((MAX_DIMENSION, MAX_DIMENSION), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            img.save(out, format="WEBP", quality=WEBP_QUALITY, method=4)
            return out.getvalue(), img.width, img.height
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise FileValidationError(f"Not a valid image: {exc}") from exc


#: Failure reasons stored in ``catalog_images.error_kind``.
KIND_RATE_LIMITED = "rate_limited"
KIND_SERVER = "server_error"
KIND_NETWORK = "network"
KIND_NOT_IMAGE = "not_image"
KIND_HTML = "html"
KIND_LFS = "lfs_pointer"
KIND_SYMLINK = "symlink"
KIND_SVG = "svg"
KIND_TOO_LARGE = "too_large"
KIND_BLOCKED = "blocked_host"
KIND_HTTP = "http_error"
KIND_NOT_FOUND = "not_found"

MAX_BACKOFF_SECONDS = 6 * 3600
MAX_RETRY_AFTER = 3600.0


def sniff_non_image(data: bytes) -> tuple[str, str] | None:
    """Recognise bodies that are clearly not a raster image.

    Returns ``(kind, human message)`` for HTML pages, git-LFS pointers, SVG and
    short text files (a git symlink whose target could not be followed).
    """
    head = data[:512].lstrip().lower()
    if head.startswith(b"version https://git-lfs"):
        return KIND_LFS, "Puntero Git LFS en lugar de la imagen"
    if head.startswith((b"<!doctype html", b"<html", b"<head", b"<body")) or b"<html" in head:
        return KIND_HTML, "El origen devolvió una página HTML, no una imagen"
    if head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:2048].lower()):
        return KIND_SVG, "Imagen SVG: se omite (no se puede convertir a WebP)"
    if len(data) <= 512 and b"\n" not in data.strip():
        try:
            text = data.decode("utf-8").strip()
        except UnicodeDecodeError:
            return None
        if text and text.isprintable():
            return KIND_SYMLINK, "Enlace simbólico de git sin imagen de destino"
    return None


class HostLimiter:
    """Per-host pacing: ``rps`` requests/second plus ``Retry-After`` pauses."""

    def __init__(self) -> None:
        self.next_free = 0.0
        self.blocked_until = 0.0

    async def acquire(self, rps: float) -> None:
        now = time.monotonic()
        start = max(now, self.next_free, self.blocked_until)
        self.next_free = start + (1.0 / rps if rps > 0 else 0.0)
        wait = start - now
        if wait > 0:
            await asyncio.sleep(wait)

    def penalize(self, seconds: float) -> None:
        until = time.monotonic() + min(max(seconds, 0.0), MAX_RETRY_AFTER)
        self.blocked_until = max(self.blocked_until, until)
        self.next_free = max(self.next_free, until)


_LIMITERS: dict[str, HostLimiter] = {}


def host_limiter(host: str) -> HostLimiter:
    limiter = _LIMITERS.get(host)
    if limiter is None:
        limiter = _LIMITERS[host] = HostLimiter()
    return limiter


def parse_retry_after(value: str | None) -> float | None:
    """Seconds from a ``Retry-After`` header (delta-seconds or HTTP date)."""
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return min(float(value), MAX_RETRY_AFTER)
    try:
        from email.utils import parsedate_to_datetime

        when = parsedate_to_datetime(value)
        if when.tzinfo is None:
            when = when.replace(tzinfo=UTC)
        return min(max((when - datetime.now(UTC)).total_seconds(), 0.0), MAX_RETRY_AFTER)
    except (TypeError, ValueError):
        return None


def backoff_seconds(attempts: int, base: float, retry_after: float | None = None) -> float:
    """Exponential backoff (capped) that never undercuts ``Retry-After``."""
    delay = min(base * (2 ** max(attempts - 1, 0)), MAX_BACKOFF_SECONDS)
    return max(delay, retry_after or 0.0)


@dataclass
class _Outcome:
    ok: bool = False
    error: str | None = None
    meta: tuple = (None, None, None)
    kind: str | None = None
    missing: bool = False
    transient: bool = False
    retry_after: float | None = None


def _write_atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def disk_usage(upload_dir: str) -> dict[str, int]:
    """Free/total bytes of the volume holding ``upload_dir``."""
    target = Path(upload_dir)
    while not target.exists() and target != target.parent:
        target = target.parent
    usage = shutil.disk_usage(target)
    return {"total_bytes": usage.total, "free_bytes": usage.free, "used_bytes": usage.used}


_PUBLIC_HOSTS: dict[str, float] = {}
_PUBLIC_TTL = 600.0


class _DnsError(Exception):
    """Name resolution failed (network down): retry later, do not blame the URL."""


def _host_is_public(host: str) -> bool:
    """True when every address ``host`` resolves to is a public one (SSRF guard).

    Raises:
        _DnsError: If the name cannot be resolved right now.
    """
    now = time.monotonic()
    if _PUBLIC_HOSTS.get(host, 0.0) > now:
        return True
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError as exc:
        raise _DnsError(f"DNS lookup failed for {host}: {exc}") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (
            ip.is_private or ip.is_loopback or ip.is_link_local
            or ip.is_multicast or ip.is_reserved or ip.is_unspecified
        ):
            return False
    _PUBLIC_HOSTS[host] = now + _PUBLIC_TTL
    return True


# ----------------------------------------------------------------------
# DB-backed service
# ----------------------------------------------------------------------


class CatalogImageService:
    """Queries and manual-upload storage for catalog images."""

    def __init__(self, db: AsyncSession, upload_dir: str) -> None:
        self._db = db
        self._upload_dir = upload_dir

    # -- resolution ----------------------------------------------------

    async def local_urls(self, urls: list[str]) -> dict[str, str]:
        """Map source URL -> local URL for the ones already mirrored."""
        remote = {u: url_hash(u) for u in set(urls) if u and not is_local_url(u)}
        if not remote:
            return {}
        done: set[str] = set()
        hashes = list(set(remote.values()))
        for i in range(0, len(hashes), 500):
            chunk = hashes[i : i + 500]
            rows = await self._db.execute(
                select(CatalogImage.url_hash).where(
                    CatalogImage.url_hash.in_(chunk),
                    CatalogImage.status == STATUS_DONE,
                )
            )
            done.update(rows.scalars())
        return {u: local_url_for(h) for u, h in remote.items() if h in done}

    @staticmethod
    def item_urls(item: CatalogItem) -> list[str]:
        urls = [i.get("url") for i in (item.images or []) if isinstance(i, dict)]
        if item.cover_image_url:
            urls.append(item.cover_image_url)
        return [u for u in urls if u]

    # -- manual uploads ------------------------------------------------

    async def store_upload(self, data: bytes) -> dict:
        """Process an admin-uploaded photo and store it in the mirror tree.

        Returns ``{"url": "/uploads/catalog/..webp", "width", "height"}``.
        """
        if len(data) > MAX_UPLOAD_BYTES:
            raise FileValidationError("Image exceeds the 15 MB limit")
        webp, width, height = await asyncio.to_thread(process_image, data)
        digest = hashlib.sha256(webp).hexdigest()
        path = Path(self._upload_dir) / relative_path(digest)
        await asyncio.to_thread(_write_atomic, path, webp)
        local = local_url_for(digest)
        await self.register_local(digest, local, len(webp), width, height)
        return {"url": local, "width": width, "height": height}

    async def register_local(
        self, digest: str, local: str, size: int, width: int, height: int
    ) -> None:
        """Record a locally stored file in the mirror table (idempotent)."""
        exists = (
            await self._db.execute(
                select(CatalogImage.id).where(CatalogImage.url_hash == digest)
            )
        ).first()
        if exists is None:
            self._db.add(
                CatalogImage(
                    url_hash=digest, source_url=local, status=STATUS_DONE,
                    size_bytes=size, width=width, height=height,
                )
            )
            await self._db.flush()

    # -- queue ---------------------------------------------------------

    async def enqueue(self, catalog_id: str | None = None) -> int:
        """Register every not-yet-known image URL as ``pending``.

        Returns the number of newly queued URLs.
        """
        stmt = select(Catalog.id)
        if catalog_id:
            stmt = stmt.where(Catalog.id == catalog_id)
        catalog_ids = list((await self._db.execute(stmt)).scalars())
        added = 0
        for cid in catalog_ids:
            rows = await self._db.execute(
                select(CatalogItem.images, CatalogItem.cover_image_url).where(
                    CatalogItem.catalog_id == cid
                )
            )
            wanted: dict[str, str] = {}
            for images, cover in rows:
                for entry in images or []:
                    url = entry.get("url") if isinstance(entry, dict) else None
                    if url:
                        wanted[url_hash(url)] = url
                if cover:
                    wanted[url_hash(cover)] = cover
            wanted = {
                h: u for h, u in wanted.items()
                if u.lower().startswith(("http://", "https://"))
            }
            if not wanted:
                continue
            known: set[str] = set()
            hashes = list(wanted)
            for i in range(0, len(hashes), 500):
                chunk = hashes[i : i + 500]
                known.update(
                    (
                        await self._db.execute(
                            select(CatalogImage.url_hash).where(
                                CatalogImage.url_hash.in_(chunk)
                            )
                        )
                    ).scalars()
                )
            for h, u in wanted.items():
                if h not in known:
                    self._db.add(
                        CatalogImage(url_hash=h, source_url=u[:2000], status=STATUS_PENDING)
                    )
                    added += 1
            await self._db.commit()
        return added

    async def reset_failed(self) -> int:
        rows = await self._db.execute(
            select(CatalogImage).where(CatalogImage.status == STATUS_FAILED)
        )
        n = 0
        for row in rows.scalars():
            row.status = STATUS_PENDING
            row.attempts = 0
            row.retry_at = None
            n += 1
        await self._db.commit()
        return n

    async def requeue_transient_failures(self) -> int:
        """Failures caused by rate limits / server errors are not final: retry them.

        Older versions recorded ``HTTP 429`` and friends as plain failures.
        """
        res = await self._db.execute(
            update(CatalogImage)
            .where(
                CatalogImage.status == STATUS_FAILED,
                or_(
                    CatalogImage.error.like("%HTTP 429%"),
                    CatalogImage.error.like("%HTTP 5%"),
                    CatalogImage.error.like("%_TransientError%"),
                    CatalogImage.error.like("%Timeout%"),
                    CatalogImage.error_kind.in_((KIND_RATE_LIMITED, KIND_SERVER, KIND_NETWORK)),
                ),
            )
            .values(status=STATUS_PENDING, attempts=0, retry_at=None, error_kind=None)
            .execution_options(synchronize_session=False)
        )
        await self._db.commit()
        return res.rowcount or 0

    async def has_due_pending(self) -> bool:
        now = datetime.now(UTC).replace(tzinfo=None)
        row = (
            await self._db.execute(
                select(CatalogImage.id)
                .where(
                    CatalogImage.status == STATUS_PENDING,
                    or_(CatalogImage.retry_at.is_(None), CatalogImage.retry_at <= now),
                )
                .limit(1)
            )
        ).first()
        return row is not None

    # -- reporting -----------------------------------------------------

    async def stats(self) -> dict:
        rows = await self._db.execute(
            select(
                CatalogImage.status,
                func.count(),
                func.coalesce(func.sum(CatalogImage.size_bytes), 0),
            ).group_by(CatalogImage.status)
        )
        counts = {STATUS_PENDING: 0, STATUS_DONE: 0, STATUS_FAILED: 0, STATUS_MISSING: 0}
        size = 0
        for status, n, total in rows:
            counts[status] = n
            size += int(total or 0)
        reasons_rows = await self._db.execute(
            select(CatalogImage.status, CatalogImage.error_kind, func.count())
            .where(
                CatalogImage.error_kind.is_not(None),
                CatalogImage.status.in_((STATUS_FAILED, STATUS_PENDING, STATUS_MISSING)),
            )
            .group_by(CatalogImage.status, CatalogImage.error_kind)
        )
        reasons: dict[str, dict[str, int]] = {}
        for status, kind, n in reasons_rows:
            reasons.setdefault(status, {})[kind] = n
        retrying = (
            await self._db.execute(
                select(func.count()).select_from(CatalogImage).where(
                    CatalogImage.status == STATUS_PENDING, CatalogImage.retry_at.is_not(None)
                )
            )
        ).scalar_one()
        return {
            "reasons": reasons,
            "retrying": retrying,
            "total": sum(counts.values()),
            "done": counts[STATUS_DONE],
            "pending": counts[STATUS_PENDING],
            "failed": counts[STATUS_FAILED],
            "missing": counts[STATUS_MISSING],
            "mirrored_bytes": size,
            **disk_usage(self._upload_dir),
        }

    async def failures(self, limit: int = 100) -> list[dict]:
        rows = await self._db.execute(
            select(CatalogImage)
            .where(CatalogImage.status == STATUS_FAILED)
            .order_by(CatalogImage.updated_at.desc())
            .limit(limit)
        )
        return [
            {"url": r.source_url, "error": r.error, "attempts": r.attempts,
             "kind": r.error_kind}
            for r in rows.scalars()
        ]


# ----------------------------------------------------------------------
# Background runner
# ----------------------------------------------------------------------


class ImageMirrorRunner:
    """Single background job that mirrors every pending catalog image."""

    def __init__(self) -> None:
        self._task: asyncio.Task | None = None
        self._stop = False
        self._rescan = False
        # Serialises queue scans: two scans racing would insert the same URL twice.
        self._enqueue_lock = asyncio.Lock()
        self.reset_state()

    def reset_state(self) -> None:
        self.state: dict = {
            "running": False,
            "started_at": None,
            "finished_at": None,
            "processed": 0,
            "succeeded": 0,
            "failed": 0,
            "missing": 0,
            "retry_later": 0,
            "error": None,
            "phase": "idle",
        }

    @property
    def running(self) -> bool:
        return self._task is not None and not self._task.done()

    def status(self) -> dict:
        return {**self.state, "running": self.running}

    async def start(
        self,
        *,
        session_factory: Callable[[], AsyncSession],
        upload_dir: str,
        catalog_id: str | None = None,
        retry_failed: bool = False,
        client_factory: Callable[[], httpx.AsyncClient] | None = None,
        host_check: Callable[[str], bool] | None = None,
    ) -> dict:
        """Start (or resume) the job. No-op when one is already running.

        Raises:
            ToolUnavailableError: If less than the configured free space would remain.
        """
        ensure_online("catalog-image-mirror")
        settings = get_settings()
        async with self._enqueue_lock:
            async with session_factory() as db:
                svc = CatalogImageService(db, upload_dir)
                if retry_failed:
                    await svc.reset_failed()
                # Queue before the space check so the estimate sees the real backlog.
                await svc.enqueue(catalog_id)
                pending = (
                    await db.execute(
                        select(func.count()).select_from(CatalogImage).where(
                            CatalogImage.status == STATUS_PENDING
                        )
                    )
                ).scalar_one()
            if self.running:
                # New URLs (another catalog was just loaded): the feeder rescans.
                self._rescan = True
                return self.status()
            self._check_space(upload_dir, pending)
            self.reset_state()
            self._stop = False
            self._rescan = False
            self.state.update(
                running=True, phase="downloading",
                started_at=datetime.now(UTC).isoformat(),
            )
            self._task = asyncio.create_task(
                self._run(
                    session_factory, upload_dir, settings,
                    client_factory or self._default_client,
                    host_check or (lambda h: True if settings.IMAGE_MIRROR_ALLOW_PRIVATE
                                   else _host_is_public(h)),
                )
            )
        return self.status()

    def stop(self) -> None:
        self._stop = True

    async def wait(self) -> None:
        if self._task is not None:
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

    # -- internals -----------------------------------------------------

    @staticmethod
    def _default_client() -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=10.0),
            headers={"User-Agent": USER_AGENT, "Accept": "image/*"},
            follow_redirects=False,
        )

    @staticmethod
    def _check_space(upload_dir: str, pending: int) -> None:
        settings = get_settings()
        free = disk_usage(upload_dir)["free_bytes"]
        need = pending * settings.IMAGE_MIRROR_EST_BYTES
        floor = int(settings.IMAGE_MIRROR_MIN_FREE_GB * 1024**3)
        if free - need < floor:
            raise ToolUnavailableError(
                "Not enough disk space to mirror images: "
                f"{free // 1024**2} MB free, ~{need // 1024**2} MB needed, "
                f"{floor // 1024**2} MB must stay free"
            )

    async def _run(self, session_factory, upload_dir, settings, client_factory, host_check):
        queue: asyncio.Queue = asyncio.Queue(maxsize=200)
        try:
            async with client_factory() as client:
                while True:
                    workers = [
                        asyncio.create_task(
                            self._worker(queue, client, session_factory, upload_dir,
                                         settings, host_check)
                        )
                        for _ in range(max(1, settings.IMAGE_MIRROR_WORKERS))
                    ]
                    try:
                        await self._feed(queue, session_factory, upload_dir)
                    finally:
                        for _ in workers:
                            await queue.put(None)
                        await asyncio.gather(*workers, return_exceptions=True)
                    # URLs queued while we were running (another catalog loaded).
                    if self._rescan and not self._stop:
                        self._rescan = False
                        continue
                    break
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # pragma: no cover - defensive
            logger.exception("image mirror crashed")
            self.state["error"] = str(exc)
        finally:
            self.state.update(
                running=False, phase="idle",
                finished_at=datetime.now(UTC).isoformat(),
            )

    async def _feed(self, queue, session_factory, upload_dir) -> None:
        last_id: str | None = None
        checked = 0
        while not self._stop:
            async with session_factory() as db:
                stmt = (
                    select(CatalogImage.id, CatalogImage.url_hash, CatalogImage.source_url)
                    .where(
                        CatalogImage.status == STATUS_PENDING,
                        or_(
                            CatalogImage.retry_at.is_(None),
                            CatalogImage.retry_at <= datetime.now(UTC).replace(tzinfo=None),
                        ),
                    )
                    .order_by(CatalogImage.id)
                    .limit(200)
                )
                if last_id:
                    stmt = stmt.where(CatalogImage.id > last_id)
                batch = (await db.execute(stmt)).all()
            if not batch:
                if self._rescan and not self._stop:
                    self._rescan = False
                    last_id = None
                    continue
                return
            last_id = batch[-1][0]
            for row in batch:
                if self._stop:
                    return
                checked += 1
                if checked % 100 == 0:
                    floor = int(get_settings().IMAGE_MIRROR_MIN_FREE_GB * 1024**3)
                    if disk_usage(upload_dir)["free_bytes"] < floor:
                        self.state["error"] = "Stopped: less than the minimum free disk space"
                        self._stop = True
                        return
                await queue.put(tuple(row))

    async def _worker(self, queue, client, session_factory, upload_dir, settings, host_check):
        while True:
            job = await queue.get()
            if job is None:
                return
            row_id, digest, url = job
            out = await self._mirror_one(
                client, url, digest, upload_dir, settings, host_check
            )
            retry_later = False
            async with session_factory() as db:
                row = await db.get(CatalogImage, row_id)
                if row is not None:
                    row.attempts = (row.attempts or 0) + 1
                    if out.ok:
                        row.status = STATUS_DONE
                        row.error = row.error_kind = row.retry_at = None
                        row.size_bytes, row.width, row.height = out.meta
                    elif out.missing:
                        row.status = STATUS_MISSING
                        row.error = (out.error or "")[:500]
                        row.error_kind = out.kind or KIND_NOT_FOUND
                        row.retry_at = None
                    elif out.transient and row.attempts < settings.IMAGE_MIRROR_RETRY_MAX:
                        # Not final: try again later with exponential backoff.
                        wait = backoff_seconds(
                            row.attempts, settings.IMAGE_MIRROR_RETRY_BASE_SECONDS,
                            out.retry_after,
                        )
                        row.status = STATUS_PENDING
                        row.error = (out.error or "")[:500]
                        row.error_kind = out.kind
                        row.retry_at = datetime.now(UTC).replace(tzinfo=None) + timedelta(
                            seconds=wait
                        )
                        self.state["retry_later"] = self.state.get("retry_later", 0) + 1
                        retry_later = True
                    else:
                        row.status = STATUS_FAILED
                        row.error = (out.error or "")[:500]
                        row.error_kind = out.kind
                        row.retry_at = None
                    await db.commit()
            self.state["processed"] += 1
            if out.ok:
                self.state["succeeded"] += 1
            elif out.missing:
                self.state["missing"] += 1
            elif retry_later:
                pass
            else:
                self.state["failed"] += 1
            await asyncio.sleep(settings.IMAGE_MIRROR_DELAY_SECONDS)

    async def _mirror_one(self, client, url, digest, upload_dir, settings, host_check):
        """Download + convert one URL and classify the result."""
        target = Path(upload_dir) / relative_path(digest)
        if target.is_file():  # already on disk (resumed after a crash)
            return _Outcome(ok=True, meta=(target.stat().st_size, None, None))
        out = _Outcome(error="unknown error", transient=True, kind=KIND_NETWORK)
        for attempt in range(1, settings.IMAGE_MIRROR_MAX_ATTEMPTS + 1):
            try:
                data = await self._download(client, url, host_check)
                data = await self._follow_git_symlink(client, url, data, host_check)
                skip = sniff_non_image(data)
                if skip is not None:
                    kind, message = skip
                    if kind == KIND_SVG:
                        return _Outcome(error=message, kind=kind, missing=True)
                    return _Outcome(error=message, kind=kind)
                webp, width, height = await asyncio.to_thread(process_image, data)
                await asyncio.to_thread(_write_atomic, target, webp)
                return _Outcome(ok=True, meta=(len(webp), width, height))
            except _MissingError:
                return _Outcome(error=_MISSING, kind=KIND_NOT_FOUND, missing=True)
            except _PermanentError as exc:
                return _Outcome(error=str(exc), kind=exc.kind)
            except FileValidationError as exc:
                return _Outcome(error=str(exc), kind=KIND_NOT_IMAGE)
            except _TransientError as exc:
                out = _Outcome(
                    error=str(exc), kind=exc.kind, transient=True, retry_after=exc.retry_after
                )
                if exc.kind == KIND_RATE_LIMITED:
                    return out  # do not hammer: the host is already paused; retry later
            except (httpx.HTTPError, _DnsError, OSError) as exc:
                out = _Outcome(
                    error=f"{type(exc).__name__}: {exc}", kind=KIND_NETWORK, transient=True
                )
            if attempt < settings.IMAGE_MIRROR_MAX_ATTEMPTS:
                await asyncio.sleep(min(2 ** (attempt - 1), 8) * 0.5)
        return out

    @staticmethod
    async def _follow_git_symlink(client, url: str, data: bytes, host_check) -> bytes:
        """raw.githubusercontent serves a git *symlink* as a tiny text file holding
        the relative target path (common in libretro-thumbnails); follow it once."""
        if len(data) > 512 or b"\n" in data.strip():
            return data
        try:
            target = data.decode("utf-8").strip()
        except UnicodeDecodeError:
            return data
        if not target.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif")):
            return data
        resolved = urllib.parse.urljoin(url, urllib.parse.quote(target, safe="/()[]!',&+@-_.~"))
        return await ImageMirrorRunner._download(client, resolved, host_check)

    @staticmethod
    async def _download(client: httpx.AsyncClient, url: str, host_check) -> bytes:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            parsed = urllib.parse.urlparse(current)
            if parsed.scheme not in ("http", "https") or not parsed.hostname:
                raise _PermanentError("Only http(s) URLs can be mirrored", KIND_BLOCKED)
            ok = await asyncio.to_thread(host_check, parsed.hostname)
            if not ok:
                raise _PermanentError(
                    f"Host '{parsed.hostname}' is not a public address", KIND_BLOCKED
                )
            limiter = host_limiter(parsed.hostname)
            await limiter.acquire(get_settings().IMAGE_MIRROR_HOST_RPS)
            async with client.stream("GET", current) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        raise _PermanentError("Redirect without Location", KIND_HTTP)
                    current = urllib.parse.urljoin(current, location)
                    continue
                if resp.status_code == 429 or resp.status_code in (502, 503, 504):
                    wait = parse_retry_after(resp.headers.get("retry-after"))
                    limiter.penalize(wait if wait is not None else 5.0)
                    raise _TransientError(
                        f"HTTP {resp.status_code}",
                        KIND_RATE_LIMITED if resp.status_code == 429 else KIND_SERVER,
                        wait,
                    )
                if resp.status_code >= 500:
                    raise _TransientError(f"HTTP {resp.status_code}", KIND_SERVER)
                if resp.status_code in (404, 410):
                    raise _MissingError()
                if resp.status_code != 200:
                    raise _PermanentError(f"HTTP {resp.status_code}", KIND_HTTP)
                buf = bytearray()
                async for chunk in resp.aiter_bytes():
                    buf.extend(chunk)
                    if len(buf) > MAX_DOWNLOAD_BYTES:
                        raise _PermanentError("Image exceeds the 15 MB limit", KIND_TOO_LARGE)
                return bytes(buf)
        raise _PermanentError("Too many redirects", KIND_HTTP)


_MISSING = "no image at the source (404/410)"


class _MissingError(Exception):
    """The source has no picture for this item: skipped, not a failure."""


class _PermanentError(Exception):
    """Do not retry (not an image, blocked host...)."""

    def __init__(self, message: str, kind: str = KIND_HTTP) -> None:
        super().__init__(message)
        self.kind = kind


class _TransientError(Exception):
    """Retry later with backoff (5xx, 429)."""

    def __init__(
        self, message: str, kind: str = KIND_SERVER, retry_after: float | None = None
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.retry_after = retry_after


#: Process-wide runner used by the API.
mirror_runner = ImageMirrorRunner()


def autostart_enabled() -> bool:
    return get_settings().IMAGE_MIRROR_AUTOSTART and not is_offline()


_background: set[asyncio.Task] = set()


async def kick_mirror(catalog_id: str | None = None) -> None:
    """Start the mirror in the background after a catalog load (best effort).

    Also used at startup to resume pending rows. Never raises.
    """
    if not autostart_enabled():
        return
    from core.database import async_session_factory

    async def _go() -> None:
        try:
            if catalog_id is None:
                # Rate-limit / server-error failures of older runs are not final.
                async with async_session_factory() as db:
                    svc = CatalogImageService(db, get_settings().UPLOAD_DIR)
                    await svc.requeue_transient_failures()
            await mirror_runner.start(
                session_factory=async_session_factory,
                upload_dir=get_settings().UPLOAD_DIR,
                catalog_id=catalog_id,
            )
        except (ToolUnavailableError, ValidationError) as exc:
            mirror_runner.state["error"] = str(exc)
            logger.warning("image mirror not started: %s", exc)
        except Exception:  # pragma: no cover - startup resume must not crash the app
            logger.warning("image mirror failed to start", exc_info=True)

    task = asyncio.create_task(_go())
    _background.add(task)
    task.add_done_callback(_background.discard)


async def retry_due_images() -> bool:
    """Start a run when transient failures are due for another attempt."""
    if not autostart_enabled() or mirror_runner.running:
        return False
    from core.database import async_session_factory

    async with async_session_factory() as db:
        due = await CatalogImageService(db, get_settings().UPLOAD_DIR).has_due_pending()
    if due:
        await kick_mirror()
    return due
