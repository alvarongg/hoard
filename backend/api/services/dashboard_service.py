"""Home dashboard: one aggregate (``GET /api/dashboard``) plus a method per widget."""

from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import and_, delete, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import Collection, CollectionItem, CollectionItemMembership
from api.models.dashboard import DismissedAlert
from api.models.image import ItemImage
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.fx_service import analyze_move
from api.services.pricecharting_service import SOURCE_LABEL
from api.services.valuation_service import Valuation, acquired_on, as_date
from api.services.warranty_alerts import warranty_alerts

PERIODS = (7, 30, 90)
SPARK_POINTS = 24
ALERT_WINDOW_DAYS = 14
FAILING_STREAK = 3
NEEDS_ATTENTION = re.compile(r"login|sesi[oó]n|session|challenge|captcha|verific|cloudflare", re.I)
PRICECHARTING = "pricecharting"


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


@dataclass(slots=True)
class Obs:
    id: str
    watch_id: str
    at: datetime
    ok: bool
    price: float | None
    currency: str | None
    usd: float | None
    ars: float | None
    in_stock: bool | None
    error: str | None


def _spark(values: list[float], n: int = SPARK_POINTS) -> list[float]:
    if len(values) <= n:
        return [round(v, 2) for v in values]
    step = (len(values) - 1) / (n - 1)
    return [round(values[round(i * step)], 2) for i in range(n)]


def _pct(old: float | None, new: float | None) -> float | None:
    if not old or new is None:
        return None
    return (new - old) / old * 100.0


class DashboardService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._items: list[CollectionItem] | None = None
        self._val: Valuation | None = None
        self._members: dict[str, set[str]] | None = None
        self._obs: dict[str, list[Obs]] | None = None
        self._watches: list[tuple[PriceWatch, WishlistItem, str]] | None = None

    # -- shared loaders ----------------------------------------------------------

    async def _owned(self) -> tuple[list[CollectionItem], Valuation, dict[str, set[str]]]:
        if self._items is None:
            self._items = list((await self._db.execute(select(CollectionItem))).scalars())
            self._val = await Valuation.load(self._db, self._items)
            members: dict[str, set[str]] = {i.id: {i.collection_id} for i in self._items}
            for item_id, coll_id in (
                await self._db.execute(
                    select(
                        CollectionItemMembership.collection_item_id,
                        CollectionItemMembership.collection_id,
                    )
                )
            ).all():
                members.setdefault(item_id, set()).add(coll_id)
            self._members = members
        assert self._val is not None and self._members is not None
        return self._items, self._val, self._members

    async def _watch_rows(self) -> list[tuple[PriceWatch, WishlistItem, str]]:
        """Every watch with its wishlist entry and the catalog item title."""
        if self._watches is None:
            rows = (
                await self._db.execute(
                    select(PriceWatch, WishlistItem, CatalogItem.title)
                    .join(WishlistItem, WishlistItem.id == PriceWatch.wishlist_item_id)
                    .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
                )
            ).all()
            self._watches = [(w, wi, title) for w, wi, title in rows]
        return self._watches

    async def _observations(self) -> dict[str, list[Obs]]:
        if self._obs is None:
            since = _now() - timedelta(days=max(PERIODS) + 1)
            out: dict[str, list[Obs]] = defaultdict(list)
            rows = (
                await self._db.execute(
                    select(
                        PriceObservation.id,
                        PriceObservation.watch_id,
                        PriceObservation.observed_at,
                        PriceObservation.ok,
                        PriceObservation.price,
                        PriceObservation.currency,
                        PriceObservation.price_usd,
                        PriceObservation.price_ars,
                        PriceObservation.in_stock,
                        PriceObservation.error,
                    )
                    .where(PriceObservation.observed_at >= since)
                    .order_by(PriceObservation.observed_at, PriceObservation.id)
                )
            ).all()
            for r in rows:
                out[r[1]].append(
                    Obs(
                        r[0],
                        r[1],
                        r[2],
                        bool(r[3]),
                        float(r[4]) if r[4] is not None else None,
                        r[5],
                        float(r[6]) if r[6] is not None else None,
                        float(r[7]) if r[7] is not None else None,
                        r[8],
                        r[9],
                    )
                )
            self._obs = dict(out)
        return self._obs

    async def _latest_obs(self, watch_id: str) -> Obs | None:
        """Latest OK observation, also when older than the preloaded window."""
        cached = [o for o in (await self._observations()).get(watch_id, []) if o.ok]
        if cached:
            return cached[-1]
        row = (
            (
                await self._db.execute(
                    select(PriceObservation)
                    .where(PriceObservation.watch_id == watch_id, PriceObservation.ok.is_(True))
                    .order_by(PriceObservation.observed_at.desc())
                    .limit(1)
                )
            )
            .scalars()
            .first()
        )
        if row is None:
            return None
        return Obs(
            row.id,
            row.watch_id,
            row.observed_at,
            True,
            float(row.price) if row.price is not None else None,
            row.currency,
            float(row.price_usd) if row.price_usd is not None else None,
            float(row.price_ars) if row.price_ars is not None else None,
            row.in_stock,
            row.error,
        )

    # -- 1. summary ----------------------------------------------------------------

    async def summary(self) -> dict[str, Any]:
        items, val, members = await self._owned()
        today = date.today()
        paid_usd = paid_ars = value_usd = value_ars = 0.0
        paired_paid = paired_value = 0.0
        paid_unknown = 0
        by_source: dict[str, int] = defaultdict(int)
        per_collection: dict[str, dict[str, float]] = defaultdict(
            lambda: {"count": 0, "paid": 0.0, "value": 0.0}
        )
        for it in items:
            paid = val.paid_usd(it)
            v = val.value(it)
            by_source[v.source] += 1
            if paid is None:
                paid_unknown += 1
            else:
                paid_usd += paid
                paid_ars += val.ars(paid, as_date(it.purchase_date) or acquired_on(it)) or 0.0
            if v.usd is not None:
                value_usd += v.usd
                value_ars += val.ars(v.usd, today) or 0.0
            if paid is not None and v.usd is not None:
                paired_paid += paid
                paired_value += v.usd
            for cid in members.get(it.id, {it.collection_id}):
                row = per_collection[cid]
                row["count"] += 1
                row["paid"] += paid or 0.0
                row["value"] += v.usd or 0.0
        colls = (
            (await self._db.execute(select(Collection).where(Collection.is_active.is_(True))))
            .scalars()
            .all()
        )
        collections = []
        for c in sorted(colls, key=lambda c: c.name.lower()):
            row = per_collection.get(c.id, {"count": 0, "paid": 0.0, "value": 0.0})
            goal = c.goal_items_count
            collections.append(
                {
                    "id": c.id,
                    "name": c.name,
                    "items": int(row["count"]),
                    "goal": goal,
                    "completion_pct": min(100.0, row["count"] / goal * 100.0) if goal else None,
                    "paid_usd": round(row["paid"], 2),
                    "value_usd": round(row["value"], 2),
                }
            )
        return {
            "items_owned": len(items),
            "collections_count": len(colls),
            "paid_usd": round(paid_usd, 2),
            "paid_ars": round(paid_ars, 2),
            "value_usd": round(value_usd, 2),
            "value_ars": round(value_ars, 2),
            "gain_pct": _pct(paired_paid, paired_value),
            "paid_unknown": paid_unknown,
            "value_sources": dict(by_source),
            "fx_rate": val.rate(today),
            "collections": collections,
        }

    # -- 2. wishlist ----------------------------------------------------------------

    async def _wanted(self) -> list[tuple[WishlistItem, str, str | None]]:
        rows = (
            await self._db.execute(
                select(WishlistItem, CatalogItem.title, CatalogItem.related_items_group)
                .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
                .where(WishlistItem.is_active.is_(True), WishlistItem.is_acquired.is_(False))
            )
        ).all()
        return [(w, t, g) for w, t, g in rows]

    async def _best_offers(self) -> dict[str, dict[str, Any]]:
        """Best current offer (lowest USD, in stock or unknown stock) per wishlist entry."""
        best: dict[str, dict[str, Any]] = {}
        for watch, wi, _title in await self._watch_rows():
            if watch.source == PRICECHARTING or not watch.enabled:
                continue
            if not wi.is_active or wi.is_acquired:
                continue
            o = await self._latest_obs(watch.id)
            if o is None or o.usd is None or o.in_stock is False:
                continue
            cur = best.get(wi.id)
            if cur is None or o.usd < cur["price_usd"]:
                best[wi.id] = {
                    "watch_id": watch.id,
                    "shop": watch.domain,
                    "url": watch.url,
                    "price": o.price,
                    "currency": o.currency,
                    "price_usd": o.usd,
                    "in_stock": o.in_stock,
                    "observed_at": o.at,
                    "obs_id": o.id,
                }
        for wid, offer in (await self._local_offers()).items():
            cur = best.get(wid)
            if cur is None or offer["price_usd"] < cur["price_usd"]:
                best[wid] = offer
        return best

    async def _local_offers(self) -> dict[str, dict[str, Any]]:
        """Latest imported/manual price per wishlist entry (no internet, no watch needed)."""
        _, val, _ = await self._owned()
        wanted = {wi.catalog_item_id: wi for wi, _t, _g in await self._wanted()}
        latest: dict[str, CatalogPriceHistory] = {}
        ids = sorted(wanted)
        for start in range(0, len(ids), 400):
            rows = (
                await self._db.execute(
                    select(CatalogPriceHistory)
                    .where(
                        CatalogPriceHistory.catalog_item_id.in_(ids[start : start + 400]),
                        CatalogPriceHistory.source.is_distinct_from(SOURCE_LABEL),
                    )
                    .order_by(CatalogPriceHistory.price_date, CatalogPriceHistory.recorded_at)
                )
            ).scalars()
            for row in rows:
                wi = wanted[row.catalog_item_id]
                if wi.desired_condition and wi.desired_condition != row.condition:
                    continue
                latest[row.catalog_item_id] = row
        out: dict[str, dict[str, Any]] = {}
        for cid, row in latest.items():
            usd = val.to_usd(row.price, row.currency, row.price_date)
            if usd is None:
                continue
            out[wanted[cid].id] = {
                "watch_id": None,
                "shop": row.source or "local",
                "url": row.source_url,
                "price": float(row.price),
                "currency": row.currency,
                "price_usd": usd,
                "in_stock": None,
                "observed_at": datetime.combine(row.price_date, datetime.min.time()),
                "obs_id": row.id,
            }
        return out

    async def wishlist(self, limit: int = 5) -> dict[str, Any]:
        _, val, _ = await self._owned()
        wanted = await self._wanted()
        best = await self._best_offers()
        today = date.today()
        budget = 0.0
        under: list[dict[str, Any]] = []
        closest: list[dict[str, Any]] = []
        for wi, title, _g in wanted:
            max_usd = val.to_usd(wi.max_price, wi.currency, today)
            if max_usd:
                budget += max_usd
            offer = best.get(wi.id)
            if not offer or not max_usd:
                continue
            row = {
                "id": wi.id,
                "title": title,
                "max_price": float(wi.max_price),
                "max_currency": wi.currency,
                "max_usd": round(max_usd, 2),
                **offer,
            }
            if offer["price_usd"] <= max_usd:
                under.append(row)
            else:
                row["over_pct"] = (offer["price_usd"] / max_usd - 1) * 100.0
                closest.append(row)
        under.sort(key=lambda r: r["price_usd"] / r["max_usd"])
        closest.sort(key=lambda r: r["over_pct"])
        recent = sorted(wanted, key=lambda r: r[0].created_at, reverse=True)[:limit]
        items, _v, _m = await self._owned()
        owned_cat = {i.catalog_item_id for i in items}
        owned_titles: dict[str, str] = {}
        owned_groups: set[str] = set()
        if owned_cat:
            for cid, title, group in (
                await self._db.execute(
                    select(
                        CatalogItem.id, CatalogItem.title, CatalogItem.related_items_group
                    ).where(CatalogItem.id.in_(sorted(owned_cat)[:5000]))
                )
            ).all():
                owned_titles[title.strip().lower()] = cid
                if group:
                    owned_groups.add(group)
        other_edition = [
            {"id": wi.id, "title": title}
            for wi, title, group in wanted
            if wi.catalog_item_id not in owned_cat
            and (title.strip().lower() in owned_titles or (group and group in owned_groups))
        ]
        return {
            "count": len(wanted),
            "budget_usd": round(budget, 2),
            "under_target_count": len(under),
            "under_target": under[:limit],
            "closest": closest[:limit],
            "recent": [
                {"id": wi.id, "title": t, "created_at": wi.created_at} for wi, t, _g in recent
            ],
            "owned_other_edition": other_edition[:limit],
            "owned_other_edition_count": len(other_edition),
        }

    # -- 3. latest scans -------------------------------------------------------------

    async def scans(self, limit: int = 10) -> dict[str, Any]:
        rows = (
            await self._db.execute(
                select(PriceObservation, PriceWatch, CatalogItem.title)
                .join(PriceWatch, PriceWatch.id == PriceObservation.watch_id)
                .join(WishlistItem, WishlistItem.id == PriceWatch.wishlist_item_id)
                .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
                .order_by(PriceObservation.observed_at.desc())
                .limit(limit)
            )
        ).all()
        latest = []
        for obs, watch, title in rows:
            prev = (
                await self._db.execute(
                    select(PriceObservation.in_stock, PriceObservation.price)
                    .where(
                        PriceObservation.watch_id == watch.id,
                        PriceObservation.ok.is_(True),
                        PriceObservation.observed_at < obs.observed_at,
                    )
                    .order_by(PriceObservation.observed_at.desc())
                    .limit(1)
                )
            ).first()
            stock_change = None
            if (
                prev is not None
                and obs.in_stock is not None
                and prev[0] is not None
                and prev[0] != obs.in_stock
            ):
                stock_change = "in_stock" if obs.in_stock else "out_of_stock"
            latest.append(
                {
                    "observation_id": obs.id,
                    "watch_id": watch.id,
                    "title": title,
                    "shop": watch.domain,
                    "source": watch.source,
                    "at": obs.observed_at,
                    "ok": bool(obs.ok),
                    "price": float(obs.price) if obs.price is not None else None,
                    "currency": obs.currency,
                    "in_stock": obs.in_stock,
                    "stock_change": stock_change,
                    "previous_price": float(prev[1]) if prev and prev[1] is not None else None,
                    "error": obs.error,
                }
            )
        failing = (
            await self._db.execute(
                select(PriceWatch, CatalogItem.title)
                .join(WishlistItem, WishlistItem.id == PriceWatch.wishlist_item_id)
                .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
                .where(PriceWatch.enabled.is_(True), PriceWatch.last_status == "error")
                .order_by(PriceWatch.last_checked_at.desc())
                .limit(limit)
            )
        ).all()
        errors = [
            {
                "watch_id": w.id,
                "title": t,
                "shop": w.domain,
                "error": w.last_error,
                "at": w.last_checked_at,
                "needs_attention": bool(w.last_error and NEEDS_ATTENTION.search(w.last_error)),
            }
            for w, t in failing
        ]
        errors.sort(key=lambda e: not e["needs_attention"])
        nxt = None
        now = _now()
        for watch, _wi, title in await self._watch_rows():
            if not watch.enabled:
                continue
            due = (
                now
                if watch.last_checked_at is None
                else watch.last_checked_at + timedelta(minutes=watch.interval_minutes)
            )
            if watch.check_requested_at is not None and (
                watch.last_checked_at is None or watch.check_requested_at > watch.last_checked_at
            ):
                due = min(due, now)
            if nxt is None or due < nxt["due_at"]:
                nxt = {"watch_id": watch.id, "title": title, "shop": watch.domain, "due_at": due}
        return {"latest": latest, "errors": errors, "next_check": nxt}

    # -- 4. movers -----------------------------------------------------------------

    async def movers(self, days: int | None = None, limit: int = 5) -> dict[str, Any]:
        periods = (days,) if days else PERIODS
        return {str(d): await self._movers_for(d, limit) for d in periods}

    async def _movers_for(self, days: int, limit: int) -> dict[str, Any]:
        today = date.today()
        since = _now() - timedelta(days=days)
        obs_map = await self._observations()
        wish: list[dict[str, Any]] = []
        for watch, wi, title in await self._watch_rows():
            if watch.source == PRICECHARTING or not wi.is_active or wi.is_acquired:
                continue
            pts = [
                o
                for o in obs_map.get(watch.id, [])
                if o.ok and o.at >= since and o.usd is not None and o.ars is not None
            ]
            if len(pts) < 2:
                continue
            res = analyze_move(
                {"usd": pts[0].usd, "ars": pts[0].ars}, {"usd": pts[-1].usd, "ars": pts[-1].ars}
            )
            wish.append(
                {
                    "id": wi.id,
                    "watch_id": watch.id,
                    "title": title,
                    "shop": watch.domain,
                    "from_usd": round(pts[0].usd, 2),
                    "to_usd": round(pts[-1].usd, 2),
                    "pct_usd": res["pct_usd"],
                    "pct_ars": res["pct_ars"],
                    "verdict": res["verdict"],
                    "spark": _spark([p.usd for p in pts if p.usd is not None]),
                }
            )
        items, val, _ = await self._owned()
        seen: dict[str, CollectionItem] = {}
        copies: dict[str, int] = defaultdict(int)
        for it in items:
            seen.setdefault(it.catalog_item_id, it)
            copies[it.catalog_item_id] += 1
        owned: list[dict[str, Any]] = []
        candidates = []
        for cid, it in seen.items():
            series = val.value_series(it, days, today)
            if len(series) >= 2 and series[0][1]:
                candidates.append((cid, it, series))
        titles: dict[str, str] = {}
        if candidates:
            ids = [c[0] for c in candidates]
            for i in range(0, len(ids), 400):
                for cid, title in (
                    await self._db.execute(
                        select(CatalogItem.id, CatalogItem.title).where(
                            CatalogItem.id.in_(ids[i : i + 400])
                        )
                    )
                ).all():
                    titles[cid] = title
        for cid, it, series in candidates:
            first_d, first_v = series[0]
            last_d, last_v = series[-1]
            res = analyze_move(
                {"usd": first_v, "ars": val.ars(first_v, first_d)},
                {"usd": last_v, "ars": val.ars(last_v, last_d)},
            )
            owned.append(
                {
                    "id": it.id,
                    "collection_id": it.collection_id,
                    "title": it.title_override or titles.get(cid, ""),
                    "copies": copies[cid],
                    "from_usd": round(first_v, 2),
                    "to_usd": round(last_v, 2),
                    "pct_usd": res["pct_usd"],
                    "pct_ars": res["pct_ars"],
                    "verdict": res["verdict"],
                    "spark": _spark([v for _, v in series]),
                }
            )

        def split(rows: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
            rows = [r for r in rows if r["pct_usd"] is not None]
            drops = sorted((r for r in rows if r["pct_usd"] < 0), key=lambda r: r["pct_usd"])
            rises = sorted((r for r in rows if r["pct_usd"] > 0), key=lambda r: -r["pct_usd"])
            return {"drops": drops[:limit], "rises": rises[:limit]}

        return {"days": days, "wishlist": split(wish), "owned": split(owned)}

    # -- 5. alerts -----------------------------------------------------------------

    async def alerts(self, include_dismissed: bool = False) -> dict[str, Any]:
        obs_map = await self._observations()
        cutoff = _now() - timedelta(days=ALERT_WINDOW_DAYS)
        out: list[dict[str, Any]] = []
        _, val, _ = await self._owned()
        today = date.today()
        wanted = {wi.id: (wi, title) for wi, title, _g in await self._wanted()}
        best = await self._best_offers()
        for wid, offer in best.items():
            wi, title = wanted.get(wid, (None, None))
            if wi is None or not wi.max_price:
                continue
            max_usd = val.to_usd(wi.max_price, wi.currency, today)
            if max_usd and offer["price_usd"] <= max_usd:
                out.append(
                    {
                        "key": (
                            f"under_target:{offer['watch_id'] or 'local'}:{wid}:"
                            f"{offer['price_usd']:.2f}"
                        ),
                        "kind": "under_target",
                        "title": title,
                        "wishlist_item_id": wid,
                        "shop": offer["shop"],
                        "price": offer["price"],
                        "currency": offer["currency"],
                        "target": float(wi.max_price),
                        "target_currency": wi.currency,
                        "at": offer["observed_at"],
                    }
                )
        for watch, wi, title in await self._watch_rows():
            seq = obs_map.get(watch.id, [])
            if not watch.enabled:
                continue
            if watch.source != PRICECHARTING and wi.is_active and not wi.is_acquired:
                oks = [o for o in seq if o.ok]
                if oks and oks[-1].at >= cutoff:
                    last = oks[-1]
                    known = [o for o in oks if o.in_stock is not None]
                    if (
                        len(known) >= 2
                        and known[-1] is last
                        and known[-2].in_stock is False
                        and last.in_stock
                    ):
                        out.append(
                            {
                                "key": f"restock:{watch.id}:{last.id}",
                                "kind": "back_in_stock",
                                "title": title,
                                "wishlist_item_id": wi.id,
                                "shop": watch.domain,
                                "price": last.price,
                                "currency": last.currency,
                                "at": last.at,
                            }
                        )
                    priced = [o for o in oks if o.usd is not None]
                    if len(priced) >= 2 and priced[-1] is last and last.usd is not None:
                        prev_min = min(o.usd for o in priced[:-1] if o.usd is not None)
                        if last.usd < prev_min - 0.005:
                            out.append(
                                {
                                    "key": f"newmin:{watch.id}:{last.id}",
                                    "kind": "new_low",
                                    "title": title,
                                    "wishlist_item_id": wi.id,
                                    "shop": watch.domain,
                                    "price": last.price,
                                    "currency": last.currency,
                                    "previous": prev_min,
                                    "at": last.at,
                                }
                            )
            tail = seq[-FAILING_STREAK:]
            if len(tail) == FAILING_STREAK and all(not o.ok for o in tail):
                out.append(
                    {
                        "key": f"failing:{watch.id}:{tail[-1].id}",
                        "kind": "watch_failing",
                        "title": title,
                        "wishlist_item_id": wi.id,
                        "shop": watch.domain,
                        "error": tail[-1].error,
                        "streak": FAILING_STREAK,
                        "at": tail[-1].at,
                    }
                )
        out.extend(await warranty_alerts(self._db, today))
        dismissed = {k for (k,) in (await self._db.execute(select(DismissedAlert.alert_key))).all()}
        visible = [a for a in out if include_dismissed or a["key"] not in dismissed]
        for a in visible:
            a["dismissed"] = a["key"] in dismissed
        visible.sort(key=lambda a: a["at"] or datetime.min, reverse=True)
        return {"items": visible, "count": len([a for a in visible if not a["dismissed"]])}

    async def dismiss_alert(self, key: str) -> None:
        if await self._db.get(DismissedAlert, key) is None:
            self._db.add(DismissedAlert(alert_key=key[:200]))
            await self._db.commit()

    async def restore_alerts(self) -> None:
        await self._db.execute(delete(DismissedAlert))
        await self._db.commit()

    # -- 6. activity -----------------------------------------------------------------

    async def activity(self, limit: int = 10) -> list[dict[str, Any]]:
        events: list[dict[str, Any]] = []
        base = select(CollectionItem, CatalogItem.title).join(
            CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id
        )
        for it, title in (
            await self._db.execute(base.order_by(CollectionItem.created_at.desc()).limit(limit))
        ).all():
            events.append(
                {
                    "kind": "added",
                    "title": it.title_override or title,
                    "item_id": it.id,
                    "collection_id": it.collection_id,
                    "at": it.created_at,
                }
            )
        for it, title in (
            await self._db.execute(
                base.where(
                    CollectionItem.updated_at > CollectionItem.created_at + timedelta(minutes=5)
                )
                .order_by(CollectionItem.updated_at.desc())
                .limit(limit)
            )
        ).all():
            events.append(
                {
                    "kind": "updated",
                    "title": it.title_override or title,
                    "item_id": it.id,
                    "collection_id": it.collection_id,
                    "at": it.updated_at,
                }
            )
        for wi, title in (
            await self._db.execute(
                select(WishlistItem, CatalogItem.title)
                .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
                .where(WishlistItem.is_acquired.is_(True))
                .order_by(WishlistItem.updated_at.desc())
                .limit(limit)
            )
        ).all():
            events.append(
                {
                    "kind": "wishlist_acquired",
                    "title": title,
                    "item_id": wi.acquired_collection_item_id,
                    "collection_id": wi.collection_id,
                    "at": wi.updated_at,
                }
            )
        events.sort(key=lambda e: e["at"], reverse=True)
        return events[:limit]

    # -- 7. value over time -------------------------------------------------------------

    async def value_history(self, points: int = 48) -> dict[str, Any]:
        items, val, _ = await self._owned()
        today = date.today()
        dated = [(acquired_on(i), i) for i in items]
        if not dated:
            return {"points": []}
        start = min(d for d, _ in dated if d is not None) if any(d for d, _ in dated) else today
        span = max((today - start).days, 1)
        step = max(1, math.ceil(span / max(points - 1, 1)))
        days = [start + timedelta(days=n) for n in range(0, span, step)] + [today]
        out = []
        for t in days:
            paid = value = paid_ars = value_ars = 0.0
            for d, it in dated:
                if d is None or d > t:
                    continue
                p = val.paid_usd(it)
                if p is not None:
                    paid += p
                    paid_ars += val.ars(p, t) or 0.0
                v = val.value(it, t).usd
                if v is not None:
                    value += v
                    value_ars += val.ars(v, t) or 0.0
            out.append(
                {
                    "date": t.isoformat(),
                    "paid_usd": round(paid, 2),
                    "value_usd": round(value, 2),
                    "paid_ars": round(paid_ars, 2),
                    "value_ars": round(value_ars, 2),
                }
            )
        return {"points": out}

    # -- 8. data quality -------------------------------------------------------------------

    async def quality(self, is_admin: bool, limit: int = 8) -> dict[str, Any]:
        no_photo_cond = ~exists().where(ItemImage.collection_item_id == CollectionItem.id)
        no_photo_count = (
            await self._db.execute(select(func.count(CollectionItem.id)).where(no_photo_cond))
        ).scalar_one()
        no_photo = [
            {"id": i, "collection_id": c, "title": t}
            for i, c, t in (
                await self._db.execute(
                    select(
                        CollectionItem.id,
                        CollectionItem.collection_id,
                        func.coalesce(CollectionItem.title_override, CatalogItem.title),
                    )
                    .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
                    .where(no_photo_cond)
                    .order_by(CollectionItem.created_at.desc())
                    .limit(limit)
                )
            ).all()
        ]
        out: dict[str, Any] = {
            "no_photo_count": no_photo_count,
            "no_photo": no_photo,
            "edited_catalog_count": 0,
            "edited_catalog": [],
            "unverified_count": None,
            "unverified": [],
        }
        edited = await self._flagged_catalog_items("edited_fields", limit)
        out["edited_catalog_count"], out["edited_catalog"] = edited
        if is_admin:
            out["unverified_count"], out["unverified"] = await self._flagged_catalog_items(
                "unverified", limit
            )
        return out

    async def _flagged_catalog_items(
        self, key: str, limit: int
    ) -> tuple[int, list[dict[str, Any]]]:
        """Catalog items whose ``custom_fields[key]`` is set (edited fields, unverified)."""
        flag = CatalogItem.custom_fields[key].as_string()
        cond = and_(flag.is_not(None), flag.not_in(["[]", "false", "null", "0", ""]))
        count = (
            await self._db.execute(select(func.count(CatalogItem.id)).where(cond))
        ).scalar_one()
        rows = (
            await self._db.execute(
                select(CatalogItem.id, CatalogItem.title, CatalogItem.catalog_id, Catalog.name)
                .join(Catalog, Catalog.id == CatalogItem.catalog_id)
                .where(cond)
                .order_by(CatalogItem.updated_at.desc())
                .limit(limit)
            )
        ).all()
        hits = [{"id": i, "title": t, "catalog_id": c, "catalog_name": n} for i, t, c, n in rows]
        return count, hits

    # -- everything -------------------------------------------------------------------------

    async def dashboard(self, is_admin: bool) -> dict[str, Any]:
        return {
            "generated_at": _now(),
            "summary": await self.summary(),
            "wishlist": await self.wishlist(),
            "scans": await self.scans(),
            "movers": await self.movers(),
            "alerts": await self.alerts(),
            "activity": await self.activity(),
            "value_history": await self.value_history(),
            "quality": await self.quality(is_admin),
        }
