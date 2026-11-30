"""Schemas for price watches and the browser-extension API."""

from __future__ import annotations

import json
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

_MAX_SELECTORS_BYTES = 8192
_SELECTOR_KEYS = {"name", "price", "stock"}


def _check_url(url: str) -> str:
    if not url.lower().startswith(("http://", "https://")) or len(url) > 2000:
        raise ValueError("url must be http(s) and at most 2000 characters")
    return url


class WatchCreate(BaseModel):
    wishlist_item_id: str
    url: str
    selectors: dict[str, Any] = Field(default_factory=dict)
    interval_minutes: int = Field(default=360, ge=15, le=7 * 24 * 60)
    currency_hint: str | None = Field(default=None, min_length=3, max_length=3)

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        return _check_url(v)

    @field_validator("selectors")
    @classmethod
    def _selectors(cls, v: dict[str, Any]) -> dict[str, Any]:
        if set(v) - _SELECTOR_KEYS:
            raise ValueError("selectors may only contain name, price and stock")
        if len(json.dumps(v)) > _MAX_SELECTORS_BYTES:
            raise ValueError("selectors too large")
        return v


class WatchUpdate(BaseModel):
    selectors: dict[str, Any] | None = None
    interval_minutes: int | None = Field(default=None, ge=15, le=7 * 24 * 60)
    enabled: bool | None = None
    currency_hint: str | None = Field(default=None, min_length=3, max_length=3)

    @field_validator("selectors")
    @classmethod
    def _selectors(cls, v: dict[str, Any] | None) -> dict[str, Any] | None:
        return WatchCreate._selectors(v) if v is not None else v  # type: ignore[arg-type]


class WatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    wishlist_item_id: str
    url: str
    domain: str
    selectors: dict[str, Any]
    interval_minutes: int
    enabled: bool
    currency_hint: str | None = None
    last_checked_at: datetime | None = None
    last_status: str | None = None
    last_error: str | None = None
    last_name: str | None = None
    last_price: Decimal | None = None
    last_currency: str | None = None
    last_in_stock: bool | None = None
    created_at: datetime
    item_title: str | None = None
    due: bool = False


class ObservationIn(BaseModel):
    ok: bool = True
    error: str | None = Field(default=None, max_length=500)
    name_text: str | None = Field(default=None, max_length=500)
    price_text: str | None = Field(default=None, max_length=200)
    stock_text: str | None = Field(default=None, max_length=300)


class ObservationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    watch_id: str
    observed_at: datetime
    ok: bool
    error: str | None = None
    name_text: str | None = None
    price_text: str | None = None
    stock_text: str | None = None
    price: Decimal | None = None
    currency: str | None = None
    in_stock: bool | None = None
    price_usd: Decimal | None = None
    price_ars: Decimal | None = None
    fx_rate: Decimal | None = None
    fx_type: str | None = None


class WishlistCandidate(BaseModel):
    id: str
    title: str
    max_price: Decimal | None = None
    currency: str | None = None
