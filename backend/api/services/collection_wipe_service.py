"""Delete the whole collection (every owned copy and collection) after a 3-step confirmation.

Steps the UI walks through, all checked again here:
1. ``POST /api/admin/collection-wipe/challenge`` returns counts plus a random sum
   (``a + b``) and the exact phrase to type. The answer is kept only server-side,
   expires after 5 minutes and is single use.
2. The admin types the phrase and the sum result.
3. ``POST …/backup`` (same answers) creates a fresh database backup right then and
   ``GET …/backup/{challenge_id}/download`` hands the file to the admin.
4. The admin presses the final confirm button. The wipe is refused unless the backup
   of step 3 exists and was downloaded, so the data can always be restored.

Kept: catalogs and their items, images and price history, categories, part types,
suppliers, accessory stock, users, tokens, settings and exchange rates.
"""

from __future__ import annotations

import secrets
import shutil
import time
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.exceptions import ValidationError

CONFIRM_PHRASE = "BORRAR MI COLECCION"
CHALLENGE_TTL_SECONDS = 300

# Child tables first. Only tables that hold the user's own collection.
WIPE_TABLES = (
    "price_observations",
    "price_watches",
    "wishlist_sightings",
    "wishlist_items",
    "dismissed_alerts",
    "pending_completions",
    "maintenance_schedules",
    "item_transactions",
    "item_images",
    "item_components",
    "item_accessories",
    "collection_item_memberships",
    "collection_items",
    "collection_catalogs",
    "collections",
)
COUNTED = {
    "collections": "collections",
    "items": "collection_items",
    "wishlist": "wishlist_items",
    "photos": "item_images",
    "price_watches": "price_watches",
}


BACKUP_WINDOW_SECONDS = 900  # time to download the backup and confirm once it exists


@dataclass
class _Challenge:
    answer: int
    expires_at: float
    user_id: str
    backup_id: str | None = None
    downloaded: bool = False


_CHALLENGES: dict[str, _Challenge] = {}


def _purge_expired(now: float) -> None:
    for key in [k for k, c in _CHALLENGES.items() if c.expires_at < now]:
        _CHALLENGES.pop(key, None)


def reset_challenges() -> None:
    """Test helper."""
    _CHALLENGES.clear()


class CollectionWipeService:
    def __init__(self, session: AsyncSession, upload_dir: str) -> None:
        self._s = session
        self._upload_dir = Path(upload_dir)

    async def _existing_tables(self) -> set[str]:
        def names(sync_conn):
            from sqlalchemy import inspect

            return set(inspect(sync_conn).get_table_names())

        conn = await self._s.connection()
        return await conn.run_sync(names)

    async def counts(self) -> dict[str, int]:
        existing = await self._existing_tables()
        out: dict[str, int] = {}
        for key, table in COUNTED.items():
            if table in existing:
                out[key] = (
                    await self._s.execute(select(func.count()).select_from(text(table)))
                ).scalar_one()
            else:
                out[key] = 0
        return out

    async def challenge(self, user_id: str) -> dict:
        now = time.time()
        _purge_expired(now)
        a, b = secrets.randbelow(40) + 10, secrets.randbelow(40) + 10
        challenge_id = secrets.token_urlsafe(16)
        _CHALLENGES[challenge_id] = _Challenge(a + b, now + CHALLENGE_TTL_SECONDS, user_id)
        return {
            "challenge_id": challenge_id,
            "a": a,
            "b": b,
            "phrase": CONFIRM_PHRASE,
            "expires_in": CHALLENGE_TTL_SECONDS,
            "counts": await self.counts(),
        }

    @staticmethod
    def check(challenge_id: str, answer: int, phrase: str, user_id: str) -> _Challenge:
        """Validate the confirmation. A wrong answer or phrase burns the challenge."""
        now = time.time()
        _purge_expired(now)
        found = _CHALLENGES.get(challenge_id)
        if found is None or found.user_id != user_id:
            _CHALLENGES.pop(challenge_id, None)
            raise ValidationError("La confirmación venció o no es válida. Empezá de nuevo.")
        if phrase.strip().upper() != CONFIRM_PHRASE:
            _CHALLENGES.pop(challenge_id, None)
            raise ValidationError(f'Escribí exactamente "{CONFIRM_PHRASE}".')
        if answer != found.answer:
            _CHALLENGES.pop(challenge_id, None)
            raise ValidationError("El resultado de la suma no es correcto.")
        return found

    @staticmethod
    def attach_backup(challenge: _Challenge, backup_id: str) -> None:
        """Remember the backup made for this wipe and give time to download it."""
        challenge.backup_id = backup_id
        challenge.downloaded = False
        challenge.expires_at = time.time() + BACKUP_WINDOW_SECONDS

    @staticmethod
    def backup_for_download(challenge_id: str, user_id: str) -> str:
        """Backup id of a live challenge owned by ``user_id``; marks it as downloaded."""
        _purge_expired(time.time())
        found = _CHALLENGES.get(challenge_id)
        if found is None or found.user_id != user_id or found.backup_id is None:
            raise ValidationError("No hay un backup preparado para esta confirmación.")
        found.downloaded = True
        return found.backup_id

    @staticmethod
    def require_downloaded_backup(challenge: _Challenge) -> str:
        if challenge.backup_id is None:
            raise ValidationError("Primero generá el backup.")
        if not challenge.downloaded:
            raise ValidationError("Primero descargá el backup.")
        return challenge.backup_id

    @staticmethod
    def consume(challenge_id: str) -> None:
        _CHALLENGES.pop(challenge_id, None)

    async def wipe(self) -> dict[str, int]:
        existing = await self._existing_tables()
        counts = await self.counts()
        photo_paths: list[str] = []
        if "item_images" in existing:
            photo_paths = list(
                (await self._s.execute(text("select file_path from item_images"))).scalars()
            )
        for table in WIPE_TABLES:
            if table in existing:
                await self._s.execute(text(f"delete from {table}"))  # noqa: S608 - fixed names
        await self._s.commit()
        removed = 0
        root = self._upload_dir.resolve()
        for rel in photo_paths:
            path = (self._upload_dir / rel).resolve()
            if root not in path.parents:  # never touch files outside UPLOAD_DIR
                continue
            try:
                path.unlink(missing_ok=True)
                removed += 1
            except OSError:
                continue
            parent = path.parent
            if parent != self._upload_dir and parent.is_dir() and not any(parent.iterdir()):
                shutil.rmtree(parent, ignore_errors=True)
        return {**counts, "photo_files_removed": removed}
