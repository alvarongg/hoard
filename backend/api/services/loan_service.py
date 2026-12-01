"""Business logic for lending collection items."""

from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.collection import CollectionItem
from api.models.loan import LOAN_ACTIVE, LOAN_RETURNED, ItemLoan
from api.schemas.loan import LoanCreate, LoanEntry, LoanResponse, LoanReturn, LoanUpdate
from core import events
from core.exceptions import NotFoundError, ValidationError

LOAN_FILTERS = ("active", "overdue", "returned", "all")


def loan_response(loan: ItemLoan, today: date | None = None) -> LoanResponse:
    """Serialize a loan with its derived overdue flags."""
    today = today or date.today()
    overdue = (
        loan.status == LOAN_ACTIVE
        and loan.expected_return is not None
        and loan.expected_return < today
    )
    days = (today - loan.expected_return).days if overdue and loan.expected_return else 0
    data = LoanResponse.model_validate(loan)
    data.is_overdue = overdue
    data.days_overdue = days
    return data


class LoanService:
    """Create, return and list item loans."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def lend(self, collection_item_id: str, data: LoanCreate) -> LoanResponse:
        item = await self._get_item(collection_item_id)
        if await self._active_loan(collection_item_id) is not None:
            raise ValidationError("This item is already on loan")
        payload = data.model_dump()
        payload["loaned_at"] = payload["loaned_at"] or date.today()
        loan = ItemLoan(collection_item_id=collection_item_id, status=LOAN_ACTIVE, **payload)
        self._db.add(loan)
        await self._db.commit()
        await self._db.refresh(loan)
        await events.publish(events.LOAN_CREATED, self._event(loan, item))
        return loan_response(loan)

    async def mark_returned(self, loan_id: str, data: LoanReturn) -> LoanResponse:
        loan = await self._get_loan(loan_id)
        if loan.status == LOAN_RETURNED:
            raise ValidationError("This loan was already returned")
        returned_at = data.returned_at or date.today()
        if returned_at < loan.loaned_at:
            raise ValidationError("returned_at cannot be before loaned_at")
        loan.status = LOAN_RETURNED
        loan.returned_at = returned_at
        if data.notes:
            loan.notes = f"{loan.notes}\n{data.notes}" if loan.notes else data.notes
        await self._db.commit()
        await self._db.refresh(loan)
        item = await self._get_item(loan.collection_item_id)
        await events.publish(events.LOAN_RETURNED, self._event(loan, item))
        return loan_response(loan)

    async def update(self, loan_id: str, data: LoanUpdate) -> LoanResponse:
        loan = await self._get_loan(loan_id)
        changes = data.model_dump(exclude_unset=True)
        expected = changes.get("expected_return")
        if expected is not None and expected < loan.loaned_at:
            raise ValidationError("expected_return cannot be before loaned_at")
        for field, value in changes.items():
            setattr(loan, field, value)
        await self._db.commit()
        await self._db.refresh(loan)
        return loan_response(loan)

    async def delete(self, loan_id: str) -> None:
        loan = await self._get_loan(loan_id)
        await self._db.delete(loan)
        await self._db.commit()

    async def history_for_item(self, collection_item_id: str) -> list[LoanResponse]:
        await self._get_item(collection_item_id)
        result = await self._db.execute(
            select(ItemLoan)
            .where(ItemLoan.collection_item_id == collection_item_id)
            .order_by(ItemLoan.loaned_at.desc(), ItemLoan.created_at.desc())
        )
        return [loan_response(loan) for loan in result.scalars().all()]

    async def list_loans(self, status: str = "active") -> list[LoanEntry]:
        """List loans across items: ``active`` (on loan now), ``overdue``, ``returned``, ``all``."""
        if status not in LOAN_FILTERS:
            raise ValidationError(f"status must be one of {', '.join(LOAN_FILTERS)}")
        # The join keeps loans of trashed items out (the soft-delete filter hides the item).
        stmt = (
            select(ItemLoan)
            .join(CollectionItem, CollectionItem.id == ItemLoan.collection_item_id)
            .options(
                selectinload(ItemLoan.collection_item).selectinload(CollectionItem.catalog_item)
            )
        )
        today = date.today()
        if status in ("active", "overdue"):
            stmt = stmt.where(ItemLoan.status == LOAN_ACTIVE)
        if status == "overdue":
            stmt = stmt.where(
                ItemLoan.expected_return.is_not(None), ItemLoan.expected_return < today
            )
        if status == "returned":
            stmt = stmt.where(ItemLoan.status == LOAN_RETURNED)
        stmt = stmt.order_by(ItemLoan.expected_return.asc().nulls_last(), ItemLoan.loaned_at.desc())
        rows = (await self._db.execute(stmt)).scalars().all()
        return [self._entry(loan, today) for loan in rows]

    @staticmethod
    def _entry(loan: ItemLoan, today: date) -> LoanEntry:
        base = loan_response(loan, today)
        item = loan.collection_item
        title = item.title_override or item.catalog_item.title
        return LoanEntry(**base.model_dump(), item_title=title, collection_id=item.collection_id)

    @staticmethod
    def _event(loan: ItemLoan, item: CollectionItem) -> dict[str, object]:
        return {
            "loan_id": loan.id,
            "collection_item_id": item.id,
            "collection_id": item.collection_id,
            "borrower_name": loan.borrower_name,
            "expected_return": loan.expected_return.isoformat() if loan.expected_return else None,
        }

    async def _active_loan(self, collection_item_id: str) -> ItemLoan | None:
        result = await self._db.execute(
            select(ItemLoan).where(
                ItemLoan.collection_item_id == collection_item_id,
                ItemLoan.status == LOAN_ACTIVE,
            )
        )
        return result.scalars().first()

    async def _get_loan(self, loan_id: str) -> ItemLoan:
        loan = await self._db.get(ItemLoan, loan_id)
        if loan is None:
            raise NotFoundError(f"Loan '{loan_id}' not found")
        return loan

    async def _get_item(self, collection_item_id: str) -> CollectionItem:
        item = await self._db.get(CollectionItem, collection_item_id)
        if item is None:
            raise NotFoundError(f"Collection item '{collection_item_id}' not found")
        return item
