"""Single adapter between the money aggregations and the FX service.

Every report that adds amounts (stats, ROI, insurance, collection panels) talks only to
:class:`CurrencyConverter`. It converts through ``FxService.rate_between`` so manual rates
come first, the configured stored series is used for USD/ARS, and nothing is fetched online
(``OFFLINE_MODE`` is honoured because only stored rates are read). A missing rate yields
``None`` so callers can leave the row out and report it instead of inventing a number.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from api.services.fx_service import FxService

SUPPORTED_CURRENCIES = ("USD", "ARS")
DEFAULT_REPORT_CURRENCY = "USD"


class CurrencyConverter:
    """Converts amounts into one display currency using stored (local) rates."""

    def __init__(self, session: AsyncSession, target: str = DEFAULT_REPORT_CURRENCY) -> None:
        self.target = target.upper()
        self._fx = FxService(session)
        self._rates: dict[tuple[str, date], Decimal | None] = {}

    @classmethod
    async def for_display(cls, session: AsyncSession) -> CurrencyConverter:
        """Converter targeting the configured display (base) currency."""
        base = (await FxService(session).get_settings())["base_currency"]
        return cls(session, base)

    async def rate(self, currency: str, day: date) -> Decimal | None:
        """Units of the target currency per 1 ``currency`` on ``day`` (cached)."""
        key = (currency.upper(), day)
        if key not in self._rates:
            self._rates[key] = await self._fx.rate_between(key[0], self.target, day)
        return self._rates[key]

    async def convert(self, amount: Decimal, currency: str, day: date) -> Decimal | None:
        """Return ``amount`` in the target currency, or None if it cannot be converted."""
        currency = (currency or self.target).upper()
        if currency == self.target:
            return amount
        rate = await self.rate(currency, day)
        return None if rate is None else amount * rate
