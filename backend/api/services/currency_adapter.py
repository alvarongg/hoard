"""Single adapter between the reports and the FX service.

Reports (ROI, insurance) only talk to :class:`CurrencyConverter`. Everything they
need from ``FxService`` (its public ``get_settings`` and ``convert``) lives here,
so a redesign of the FX service only has to touch this file.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from api.services.fx_service import FxService

SUPPORTED_CURRENCIES = ("USD", "ARS")
DEFAULT_REPORT_CURRENCY = "USD"


class CurrencyConverter:
    """Converts amounts into one report currency using stored (local) rates."""

    def __init__(self, session: AsyncSession, target: str = DEFAULT_REPORT_CURRENCY) -> None:
        self.target = target.upper()
        self._fx = FxService(session)
        self._settings: dict[str, str] | None = None

    async def convert(self, amount: Decimal, currency: str, day: date) -> Decimal | None:
        """Return ``amount`` in the target currency, or None if it cannot be converted."""
        currency = (currency or self.target).upper()
        if currency == self.target:
            return amount
        if currency not in SUPPORTED_CURRENCIES or self.target not in SUPPORTED_CURRENCIES:
            return None
        if self._settings is None:
            self._settings = await self._fx.get_settings()
        result = await self._fx.convert(
            amount, currency, day, self._settings["rate_type"], self._settings["side"]
        )
        value = result.get(self.target.lower())
        return None if value is None else Decimal(str(value))
