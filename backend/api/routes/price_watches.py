"""Price watches: web UI endpoints and the browser-extension API."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import VIEWER_ROLE, get_current_user
from api.models.user import User
from api.schemas.price_watch import (
    CompareSettings,
    ConfigVersionResponse,
    DailyEntryResponse,
    ObservationIn,
    ObservationResponse,
    ParsePreviewRequest,
    WatchCreate,
    WatchResponse,
    WatchUpdate,
    WishlistCandidate,
)
from api.services.fx_service import FxService
from api.services.price_comparison import WatchComparisonService
from api.services.price_watch_service import PriceWatchService
from core.database import get_async_session
from core.offline import is_offline

router = APIRouter(prefix="/price-watches", tags=["price-watches"])
ext_router = APIRouter(prefix="/extension", tags=["extension"])


def get_service(session: AsyncSession = Depends(get_async_session)) -> PriceWatchService:
    return PriceWatchService(session)


# ----------------------------- web UI -----------------------------


@router.get("", response_model=list[WatchResponse])
async def list_watches(
    wishlist_item_id: str | None = None, svc: PriceWatchService = Depends(get_service)
) -> list[dict]:
    return [await svc.serialize(w) for w in await svc.list(wishlist_item_id)]


@router.get("/extension-status")
async def extension_status(svc: PriceWatchService = Depends(get_service)) -> dict:
    """When the browser extension last called the API (heartbeat shown in the app)."""
    return await svc.extension_status()


@router.get("/compare-settings", response_model=CompareSettings)
async def get_compare_settings(session: AsyncSession = Depends(get_async_session)) -> dict:
    """Tolerance (%) under which a shop price counts as matching PriceCharting."""
    return {"tolerance_pct": await WatchComparisonService(session).get_tolerance()}


@router.put("/compare-settings", response_model=CompareSettings)
async def set_compare_settings(
    body: CompareSettings,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> dict:
    value = await WatchComparisonService(session).set_tolerance(body.tolerance_pct)
    return {"tolerance_pct": value}


@router.get("/{watch_id}/comparison")
async def comparison(watch_id: str, svc: PriceWatchService = Depends(get_service)) -> dict:
    """Shop price vs the PriceCharting price of the watch's condition (status, delta, %)."""
    watch = await svc.get(watch_id)
    return await WatchComparisonService(svc.session).compare(watch) or {"status": "not_applicable"}


@router.post("/preview")
async def preview_reading(
    body: ParsePreviewRequest, session: AsyncSession = Depends(get_async_session)
) -> dict:
    """How the app interprets a price/stock text read from a page (nothing is stored)."""
    return PriceWatchService.preview(body, await FxService(session).get_settings())


@router.put("/{watch_id}", response_model=WatchResponse)
async def update_watch(
    watch_id: str,
    body: WatchUpdate,
    user: User = Depends(get_current_user),
    svc: PriceWatchService = Depends(get_service),
) -> dict:
    """Edit url, name, interval, selectors, currency and number format.

    Changing what a reading means (url, selectors, currency, number format) hides the
    old readings and asks the extension to read again right away.
    """
    return await svc.serialize(await svc.update(watch_id, body, user.id))


@router.get("/{watch_id}/config-history", response_model=list[ConfigVersionResponse])
async def config_history(watch_id: str, svc: PriceWatchService = Depends(get_service)):
    """Every saved configuration of the watch, newest first."""
    return await svc.config_history(watch_id)


@router.delete("/{watch_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_watch(watch_id: str, svc: PriceWatchService = Depends(get_service)) -> None:
    await svc.delete(watch_id)


@router.post("/{watch_id}/check", response_model=WatchResponse)
async def request_check(watch_id: str, svc: PriceWatchService = Depends(get_service)) -> dict:
    """Ask the extension to read this URL on its next cycle."""
    return await svc.serialize(await svc.request_check(watch_id))


@router.get("/{watch_id}/observations", response_model=list[ObservationResponse])
async def observations(
    watch_id: str, days: int = Query(365, ge=1, le=3650),
    include_stale: bool = False,
    svc: PriceWatchService = Depends(get_service),
):
    return await svc.observations(watch_id, days, include_stale)


@router.get("/{watch_id}/daily", response_model=list[DailyEntryResponse])
async def daily_entries(
    watch_id: str, days: int = Query(365, ge=1, le=3650),
    include_stale: bool = False,
    svc: PriceWatchService = Depends(get_service),
):
    """One entry per day (read changed/unchanged, no_reading or error)."""
    return await svc.daily(watch_id, days, include_stale)


@router.get("/{watch_id}/analysis")
async def analysis(
    watch_id: str, days: int = Query(365, ge=1, le=3650),
    svc: PriceWatchService = Depends(get_service),
) -> dict:
    await svc.get(watch_id)
    return await svc.analysis(watch_id, days)


# --------------------------- extension API ---------------------------


@ext_router.get("/ping")
async def ping(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> dict:
    fx = FxService(session)
    return {"ok": True, "user": user.username, "fx": await fx.get_settings()}


@ext_router.get("/wishlist", response_model=list[WishlistCandidate])
async def wishlist_candidates(
    q: str | None = None, svc: PriceWatchService = Depends(get_service)
) -> list[dict]:
    return await svc.candidates(q)


@ext_router.get("/watches", response_model=list[WatchResponse])
async def extension_watches(
    svc: PriceWatchService = Depends(get_service), user: User = Depends(get_current_user)
) -> list[dict]:
    if user.role != VIEWER_ROLE:  # read-only accounts never write the 'last seen' heartbeat
        await svc.touch_extension()
    watches = await svc.list(only_enabled=True)
    if is_offline():  # global price lookups (PriceCharting) need the internet
        watches = [w for w in watches if w.source != "pricecharting"]
    return [await svc.serialize(w) for w in watches]


@ext_router.post("/watches", response_model=WatchResponse, status_code=status.HTTP_201_CREATED)
async def extension_create_watch(
    body: WatchCreate,
    user: User = Depends(get_current_user),
    svc: PriceWatchService = Depends(get_service),
) -> dict:
    return await svc.serialize(await svc.create(body, user.id))


@ext_router.post(
    "/watches/{watch_id}/observations",
    response_model=ObservationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def extension_observation(
    watch_id: str, body: ObservationIn, svc: PriceWatchService = Depends(get_service)
):
    return await svc.record(watch_id, body)


@ext_router.put("/watches/{watch_id}", response_model=WatchResponse)
async def extension_update_watch(
    watch_id: str,
    body: WatchUpdate,
    user: User = Depends(get_current_user),
    svc: PriceWatchService = Depends(get_service),
) -> dict:
    """The extension saves a picked selector (or an edited setting) of an existing watch."""
    return await svc.serialize(await svc.update(watch_id, body, user.id))


@ext_router.post("/preview")
async def extension_preview(
    body: ParsePreviewRequest, session: AsyncSession = Depends(get_async_session)
) -> dict:
    """How the app would read the texts the extension just tested on a page."""
    return PriceWatchService.preview(body, await FxService(session).get_settings())
