"""Database-side helpers for typo-tolerant search."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from core.dialect import Dialect, current_dialect
from core.text_search import vocabulary

#: Words sampled to build the spelling vocabulary when pg_trgm is unavailable.
VOCABULARY_SAMPLE = 20000
#: ``word_similarity`` threshold applied to the ``<%`` operator for typo matching.
TRIGRAM_THRESHOLD = 0.4

_trgm_cache: dict[str, bool] = {}


def reset_trgm_cache() -> None:
    """Forget the detected pg_trgm availability (tests, after DDL)."""
    _trgm_cache.clear()


async def has_trgm(db: AsyncSession) -> bool:
    """True when the connected PostgreSQL has the ``pg_trgm`` extension installed."""
    if current_dialect(db) is not Dialect.POSTGRESQL:
        return False
    cached = _trgm_cache.get("pg_trgm")
    if cached is not None:
        return cached
    found = (
        await db.execute(text("SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm'"))
    ).first()
    _trgm_cache["pg_trgm"] = found is not None
    return found is not None


async def enable_trigram_threshold(db: AsyncSession) -> None:
    """Lower the word-similarity threshold for the current transaction."""
    await db.execute(text(f"SET LOCAL pg_trgm.word_similarity_threshold = {TRIGRAM_THRESHOLD}"))


def word_pool(rows: list[str | None]) -> list[str]:
    """Distinct folded words from sampled ``search_text`` rows."""
    return sorted(vocabulary(rows))
