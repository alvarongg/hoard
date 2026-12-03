"""Business logic for the consumables stock and its movements."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.consumable import Consumable, ConsumableMovement
from api.models.location import Location
from api.schemas.consumable import (
    DEFAULT_CONSUMABLE_CATEGORIES,
    REUSABLE_CATEGORY,
    ConsumableCreate,
    ConsumableResponse,
    ConsumableSummary,
    ConsumableUpdate,
    ExpiryEvent,
    ExpiryStatus,
    MovementCreate,
)
from api.services.location_service import LocationService
from core.exceptions import NotFoundError, ValidationError
from core.soft_delete import INCLUDE_DELETED

QUANTITY_DECIMALS = 3
_REQUIRED_FIELDS = (
    "name", "category", "unit", "min_stock", "expiry_warn_days", "consumes_on_use",
)
INITIAL_STOCK_REASON = "initial stock"


def _round(value: float) -> float:
    return round(value, QUANTITY_DECIMALS)


def is_low(consumable: Consumable) -> bool:
    """Alert condition: a threshold is set and the stock reached it."""
    return consumable.min_stock > 0 and consumable.quantity <= consumable.min_stock


def expiry_status(consumable: Consumable, today: date | None = None) -> ExpiryStatus:
    """``expired`` past the date, ``soon`` within ``expiry_warn_days``, else ``ok``."""
    if consumable.expires_on is None:
        return "none"
    today = today or date.today()
    if consumable.expires_on < today:
        return "expired"
    if consumable.expires_on <= today + timedelta(days=consumable.expiry_warn_days):
        return "soon"
    return "ok"


class ConsumableService:
    """CRUD, soft delete, stock movements and low-stock summary."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Reads
    # ------------------------------------------------------------------

    async def list(
        self,
        *,
        search: str | None = None,
        category: str | None = None,
        location_id: str | None = None,
        low_only: bool = False,
        expiry: str | None = None,
        sort: str = "name",
        skip: int = 0,
        limit: int = 200,
    ) -> list[Consumable]:
        stmt = select(Consumable)
        if search and search.strip():
            like = f"%{search.strip().lower()}%"
            stmt = stmt.where(
                or_(
                    func.lower(Consumable.name).like(like),
                    func.lower(func.coalesce(Consumable.notes, "")).like(like),
                )
            )
        if category:
            stmt = stmt.where(Consumable.category == category)
        if location_id:
            stmt = stmt.where(Consumable.location_id == location_id)
        if low_only:
            stmt = stmt.where(Consumable.min_stock > 0, Consumable.quantity <= Consumable.min_stock)
        if expiry in ("expired", "expiring", "any"):
            stmt = stmt.where(Consumable.expires_on.is_not(None))
        by_name = func.lower(Consumable.name)
        order = (Consumable.expires_on.is_(None), Consumable.expires_on, by_name)
        stmt = stmt.order_by(*(order if sort == "expiry" else (by_name,)))
        rows = list((await self._db.execute(stmt)).scalars().all())
        if expiry in ("expired", "expiring"):
            wanted = "expired" if expiry == "expired" else "soon"
            rows = [r for r in rows if expiry_status(r) == wanted]
        return rows[skip : skip + limit]

    async def get(self, consumable_id: str) -> Consumable:
        found = await self._db.get(Consumable, consumable_id)
        if found is None or found.deleted_at is not None:
            raise NotFoundError(f"Consumable '{consumable_id}' not found")
        return found

    async def categories(self) -> list[str]:
        """Default categories plus any custom one already in use."""
        counts = await self.category_counts()
        extra = sorted(c for c in counts if c not in DEFAULT_CONSUMABLE_CATEGORIES)
        return [*DEFAULT_CONSUMABLE_CATEGORIES, *extra]

    async def category_counts(self) -> dict[str, int]:
        """Number of (non-deleted) consumables per category in use."""
        stmt = select(Consumable.category, func.count()).group_by(Consumable.category)
        rows = (await self._db.execute(stmt)).all()
        return {category: count for category, count in rows if category}

    async def summary(self) -> ConsumableSummary:
        total = (await self._db.execute(select(func.count()).select_from(Consumable))).scalar_one()
        low = await self.list(low_only=True, limit=500)
        dated = await self.list(expiry="any", limit=2000)
        statuses = [expiry_status(r) for r in dated]
        return ConsumableSummary(
            expired_count=statuses.count("expired"),
            expiring_count=statuses.count("soon"),
            total=total,
            low_count=len(low),
            out_count=sum(1 for c in low if c.quantity <= 0),
            low=await self.to_responses(low),
        )

    async def expiry_events(self, start: date, end: date) -> list[ExpiryEvent]:
        """Expiry dates inside ``[start, end]`` for the maintenance calendar."""
        stmt = select(Consumable).where(
            Consumable.expires_on.is_not(None),
            Consumable.expires_on >= start,
            Consumable.expires_on <= end,
        )
        today = date.today()
        rows = (await self._db.execute(stmt.order_by(Consumable.expires_on))).scalars().all()
        return [
            ExpiryEvent(
                consumable_id=r.id, name=r.name, expires_on=r.expires_on,
                status=expiry_status(r, today), days_to_expiry=(r.expires_on - today).days,
            )
            for r in rows
        ]

    async def list_movements(
        self, consumable_id: str, *, skip: int = 0, limit: int = 100
    ) -> list[ConsumableMovement]:
        await self.get(consumable_id)
        stmt = (
            select(ConsumableMovement)
            .where(ConsumableMovement.consumable_id == consumable_id)
            .order_by(ConsumableMovement.occurred_on.desc(), ConsumableMovement.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        return list((await self._db.execute(stmt)).scalars().all())

    # ------------------------------------------------------------------
    # Writes
    # ------------------------------------------------------------------

    async def create(self, data: ConsumableCreate) -> Consumable:
        await self._check_location(data.location_id)
        values = data.model_dump(exclude={"quantity", "consumes_on_use"})
        reusable = data.consumes_on_use is False or (
            data.consumes_on_use is None and data.category == REUSABLE_CATEGORY
        )
        consumable = Consumable(**values, quantity=0, consumes_on_use=not reusable)
        self._db.add(consumable)
        await self._db.flush()
        if data.quantity > 0:
            movement = MovementCreate(
                kind="in", quantity=data.quantity, reason=INITIAL_STOCK_REASON
            )
            await self.add_movement(consumable.id, movement, commit=False)
        await self._db.commit()
        await self._db.refresh(consumable)
        return consumable

    async def update(self, consumable_id: str, data: ConsumableUpdate) -> Consumable:
        consumable = await self.get(consumable_id)
        changes = data.model_dump(exclude_unset=True)
        for required in _REQUIRED_FIELDS:
            if required in changes and changes[required] is None:
                raise ValidationError(f"{required} cannot be null")
        if changes.get("location_id"):
            await self._check_location(changes["location_id"])
        for field, value in changes.items():
            setattr(consumable, field, value)
        await self._db.commit()
        await self._db.refresh(consumable)
        return consumable

    async def delete(self, consumable_id: str) -> None:
        """Soft delete: hidden everywhere, but tasks keep their material snapshot."""
        consumable = await self.get(consumable_id)
        consumable.deleted_at = datetime.now(UTC).replace(tzinfo=None)
        await self._db.commit()

    async def restore(self, consumable_id: str) -> Consumable:
        found = (
            await self._db.execute(
                select(Consumable)
                .where(Consumable.id == consumable_id)
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one_or_none()
        if found is None:
            raise NotFoundError(f"Consumable '{consumable_id}' not found")
        found.deleted_at = None
        await self._db.commit()
        await self._db.refresh(found)
        return found

    async def add_movement(
        self,
        consumable_id: str,
        data: MovementCreate,
        *,
        maintenance_id: str | None = None,
        commit: bool = True,
    ) -> ConsumableMovement:
        """Apply a movement and keep ``quantity`` in sync.

        Raises:
            NotFoundError: Unknown or deleted consumable.
            ValidationError: Zero in/out quantity, or an ``out`` larger than the stock.
        """
        consumable = await self.get(consumable_id)
        before = consumable.quantity
        after = self._apply(consumable, data)
        movement = ConsumableMovement(
            consumable_id=consumable.id,
            kind=data.kind,
            delta=_round(after - before),
            quantity_after=after,
            reason=data.reason,
            occurred_on=data.occurred_on or date.today(),
            maintenance_id=maintenance_id,
        )
        consumable.quantity = after
        if data.kind == "in" and data.expires_on is not None:
            consumable.expires_on = data.expires_on
        self._db.add(movement)
        if commit:
            await self._db.commit()
            await self._db.refresh(movement)
        return movement

    # ------------------------------------------------------------------
    # Presentation
    # ------------------------------------------------------------------

    async def to_responses(self, rows: list[Consumable]) -> list[ConsumableResponse]:
        paths = await self._location_paths({r.location_id for r in rows if r.location_id})
        return [self._response(r, paths.get(r.location_id)) for r in rows]

    async def to_response(self, row: Consumable) -> ConsumableResponse:
        return (await self.to_responses([row]))[0]

    @staticmethod
    def _response(row: Consumable, path: str | None) -> ConsumableResponse:
        return ConsumableResponse(
            id=row.id,
            name=row.name,
            category=row.category,
            unit=row.unit,
            quantity=row.quantity,
            min_stock=row.min_stock,
            consumes_on_use=row.consumes_on_use,
            expires_on=row.expires_on,
            expiry_warn_days=row.expiry_warn_days,
            expiry_status=expiry_status(row),
            days_to_expiry=(row.expires_on - date.today()).days if row.expires_on else None,
            location_id=row.location_id,
            location_path=path,
            notes=row.notes,
            has_photo=bool(row.photo_path),
            is_low=is_low(row),
            is_out=row.quantity <= 0,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _apply(consumable: Consumable, data: MovementCreate) -> float:
        if data.kind == "adjust":
            return _round(data.quantity)
        if data.quantity <= 0:
            raise ValidationError("The quantity must be greater than zero")
        if data.kind == "in":
            return _round(consumable.quantity + data.quantity)
        if data.quantity > consumable.quantity:
            raise ValidationError(
                f"Cannot take {data.quantity:g}: only {consumable.quantity:g} in stock"
            )
        return _round(consumable.quantity - data.quantity)

    async def _check_location(self, location_id: str | None) -> None:
        if location_id and await self._db.get(Location, location_id) is None:
            raise NotFoundError(f"Location '{location_id}' not found")

    async def _location_paths(self, ids: set[str]) -> dict[str, str | None]:
        if not ids:
            return {}
        tree = await LocationService(self._db).tree()
        return {i: tree.path(i) for i in ids}
