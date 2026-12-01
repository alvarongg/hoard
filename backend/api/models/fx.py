"""Daily USD/ARS exchange rates by rate type (oficial, blue, bolsa, ...)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import Base, UUIDMixin


class FxRate(Base, UUIDMixin):
    __tablename__ = "fx_rates"
    __table_args__ = (UniqueConstraint("rate_date", "rate_type", name="uq_fx_date_type"),)

    rate_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    rate_type: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    buy: Mapped[Decimal | None] = mapped_column(Numeric(14, 4), nullable=True)
    sell: Mapped[Decimal | None] = mapped_column(Numeric(14, 4), nullable=True)
    source: Mapped[str] = mapped_column(String(40), default="dolarapi", nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    def __repr__(self) -> str:
        return f"<FxRate({self.rate_type} {self.rate_date} sell={self.sell})>"


class FxManualRate(Base, UUIDMixin):
    """A hand-entered exchange rate: 1 ``base`` = ``rate`` ``quote`` on ``rate_date``."""

    __tablename__ = "fx_manual_rates"
    __table_args__ = (
        UniqueConstraint("rate_date", "base", "quote", name="uq_fx_manual_date_pair"),
    )

    rate_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    base: Mapped[str] = mapped_column(String(3), nullable=False, index=True)
    quote: Mapped[str] = mapped_column(String(3), nullable=False, index=True)
    rate: Mapped[Decimal] = mapped_column(Numeric(18, 8), nullable=False)
    source: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    def __repr__(self) -> str:
        return f"<FxManualRate({self.base}/{self.quote} {self.rate_date} {self.rate})>"
