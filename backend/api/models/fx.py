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
