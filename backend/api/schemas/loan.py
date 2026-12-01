"""Pydantic schemas for item loans."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from api.schemas._types import StrUUID


class LoanCreate(BaseModel):
    """Lend a collection item to someone."""

    borrower_name: str = Field(..., min_length=1, max_length=200)
    borrower_contact: str | None = Field(None, max_length=200)
    loaned_at: date | None = Field(None, description="Defaults to today")
    expected_return: date | None = Field(None, description="When it should come back")
    notes: str | None = None

    @model_validator(mode="after")
    def _return_not_before_loan(self) -> LoanCreate:
        if self.loaned_at and self.expected_return and self.expected_return < self.loaned_at:
            raise ValueError("expected_return cannot be before loaned_at")
        return self


class LoanUpdate(BaseModel):
    """Edit an open loan (contact, deadline, notes)."""

    borrower_name: str | None = Field(None, min_length=1, max_length=200)
    borrower_contact: str | None = Field(None, max_length=200)
    expected_return: date | None = None
    notes: str | None = None


class LoanReturn(BaseModel):
    """Mark a loan as returned."""

    returned_at: date | None = Field(None, description="Defaults to today")
    notes: str | None = None


class LoanResponse(BaseModel):
    id: StrUUID
    collection_item_id: StrUUID
    borrower_name: str
    borrower_contact: str | None = None
    loaned_at: date
    expected_return: date | None = None
    returned_at: date | None = None
    status: str
    notes: str | None = None
    is_overdue: bool = False
    days_overdue: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class LoanEntry(LoanResponse):
    """A loan with the item it refers to (for cross-item listings)."""

    item_title: str = ""
    collection_id: StrUUID | None = None
