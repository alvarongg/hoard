"""Idempotent background backfill of the currency/FX columns of price readings.

Runs after startup (never inside ``ensure_schema``), one watch and one short
transaction batch at a time, like :mod:`core.variant_backfill`. It only fills
readings whose currency was never resolved and whose watch has no manual override;
``price`` and ``price_text`` are never modified. A second run finds nothing to do.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager

from sqlalchemy.ext.asyncio import AsyncSession

from api.services.currency_recalc_service import MODE_MISSING, CurrencyRecalcService

_log = logging.getLogger(__name__)
SessionFactory = Callable[[], AbstractAsyncContextManager[AsyncSession]]


async def run_currency_backfill(session_factory: SessionFactory) -> dict[str, int]:
    """Recompute the derived columns of every watch with unresolved readings."""
    totals = {"watches": 0, "observations": 0, "daily": 0}
    async with session_factory() as session:
        watch_ids = await CurrencyRecalcService(session).watch_ids_needing_currency()
    for watch_id in watch_ids:
        async with session_factory() as session:
            counts = await CurrencyRecalcService(session).recompute_watch(watch_id, MODE_MISSING)
        totals["watches"] += 1
        totals["observations"] += counts["observations"]
        totals["daily"] += counts["daily"]
        await asyncio.sleep(0)  # let requests in between watches
    return totals


async def _logged_backfill(session_factory: SessionFactory) -> None:
    started = time.perf_counter()
    try:
        totals = await run_currency_backfill(session_factory)
    except asyncio.CancelledError:
        raise
    except Exception:  # never take the server down over derived columns
        _log.warning("currency backfill failed", exc_info=True)
        return
    _log.info(
        "currency backfill: %d watches, %d observations, %d daily entries in %.1f s",
        totals["watches"], totals["observations"], totals["daily"],
        time.perf_counter() - started,
    )


def start_currency_backfill(session_factory: SessionFactory) -> asyncio.Task:
    """Schedule the backfill without blocking startup; cancel the task on shutdown."""
    return asyncio.create_task(_logged_backfill(session_factory))
