"""Schemas for price watches and the browser-extension API."""

from __future__ import annotations

import json
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

_MAX_SELECTORS_BYTES = 8192
_SELECTOR_KEYS = {"name", "price", "stock", "extra", "adapter"}
_MAX_EXTRA_KEYS = 20
_MAX_EXTRA_TEXT = 200
WATCH_SOURCES = {"pricecharting"}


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
    source: str | None = Field(default=None, max_length=30)

    @field_validator("source")
    @classmethod
    def _source(cls, v: str | None) -> str | None:
        if v is not None and v not in WATCH_SOURCES:
            raise ValueError("unknown watch source")
        return v

    @field_validator("url")
    @classmethod
    def _url(cls, v: str) -> str:
        return _check_url(v)

    @field_validator("selectors")
    @classmethod
    def _selectors(cls, v: dict[str, Any]) -> dict[str, Any]:
        if set(v) - _SELECTOR_KEYS:
            raise ValueError("selectors may only contain name, price, stock, extra and adapter")
        extra = v.get("extra")
        if extra is not None and (
            not isinstance(extra, dict)
            or len(extra) > _MAX_EXTRA_KEYS
            or not all(isinstance(k, str) and isinstance(s, dict) for k, s in extra.items())
        ):
            raise ValueError("extra must map up to 20 keys to selectors")
        adapter = v.get("adapter")
        if adapter is not None and (not isinstance(adapter, str) or len(adapter) > 30):
            raise ValueError("adapter must be a short string")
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
    source: str | None = None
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
    scan_state: str = "pending"
    next_check_at: datetime | None = None
    check_requested_at: datetime | None = None


class ObservationIn(BaseModel):
    ok: bool = True
    error: str | None = Field(default=None, max_length=500)
    name_text: str | None = Field(default=None, max_length=500)
    price_text: str | None = Field(default=None, max_length=200)
    stock_text: str | None = Field(default=None, max_length=300)
    structured_price_text: str | None = Field(default=None, max_length=200)
    picked_price_text: str | None = Field(default=None, max_length=200)
    extra_texts: dict[str, str] | None = None
    resolved_url: str | None = Field(default=None, max_length=2000)

    @field_validator("extra_texts")
    @classmethod
    def _extra(cls, v: dict[str, str] | None) -> dict[str, str] | None:
        if v is None:
            return v
        if len(v) > _MAX_EXTRA_KEYS:
            raise ValueError("at most 20 extra readings")
        for key, text in v.items():
            if len(key) > 40 or len(text) > _MAX_EXTRA_TEXT:
                raise ValueError("extra reading too long")
        return v

    @field_validator("resolved_url")
    @classmethod
    def _resolved(cls, v: str | None) -> str | None:
        return _check_url(v) if v else None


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
    structured_price_text: str | None = None
    picked_price_text: str | None = None
    extra_texts: dict[str, str] | None = None
    extra_prices: dict[str, float | None] | None = None
    resolved_url: str | None = None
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


class DailyEntryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day: date
    status: str
    price: Decimal | None = None
    currency: str | None = None
    price_usd: Decimal | None = None
    price_ars: Decimal | None = None
    in_stock: bool | None = None
    extra_prices: dict[str, float | None] | None = None
    reads_count: int = 0
    last_read_at: datetime | None = None
    error: str | None = None
