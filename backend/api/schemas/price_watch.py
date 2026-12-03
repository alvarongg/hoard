"""Schemas for price watches and the browser-extension API."""

from __future__ import annotations

import json
import re
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from api.services.price_comparison import COMPLETENESS, CONDITIONS, MAX_TOLERANCE_PCT
from api.services.price_parse import NUMBER_FORMATS
from api.services.stock_parse import MAX_CUSTOM_REGEX, STOCK_STATUSES

_MAX_SELECTORS_BYTES = 8192
_SELECTOR_KEYS = {"name", "price", "stock", "extra", "adapter", "stock_pattern"}
_MAX_EXTRA_KEYS = 20
_MAX_EXTRA_TEXT = 200
WATCH_SOURCES = {"pricecharting"}


def _check_stock_pattern(pattern: object) -> None:
    if not isinstance(pattern, dict) or not isinstance(pattern.get("regex"), str):
        raise ValueError("stock_pattern must be an object with a regex")
    regex = pattern["regex"]
    if not regex or len(regex) > MAX_CUSTOM_REGEX:
        raise ValueError("stock_pattern regex must have 1-200 characters")
    try:
        re.compile(regex)
    except re.error as exc:
        raise ValueError(f"stock_pattern regex is invalid: {exc}") from exc
    status = pattern.get("status")
    if status is not None and (status not in STOCK_STATUSES or status == "unknown"):
        raise ValueError("stock_pattern status is not a valid stock status")
    group = pattern.get("group")
    if group is not None and not isinstance(group, str | int):
        raise ValueError("stock_pattern group must be a name or an index")


def _check_currency(value: str | None) -> str | None:
    if value is None:
        return None
    code = value.strip().upper()
    if not re.fullmatch(r"[A-Z]{3}", code):
        raise ValueError("currency must be a 3-letter ISO code")
    return code


def _check_number_format(value: str | None) -> str | None:
    if value is not None and value not in NUMBER_FORMATS:
        raise ValueError("number_format must be auto, eu or us")
    return value


def _check_choice(value: str | None, allowed: tuple[str, ...], name: str) -> str | None:
    """"" clears the field; anything else must be one of ``allowed``."""
    if not value:
        return None
    if value not in allowed:
        raise ValueError(f"{name} must be one of {', '.join(allowed)}")
    return value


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
    currency_override: str | None = Field(default=None, max_length=3)
    number_format: str = "auto"
    label: str | None = Field(default=None, max_length=200)
    source: str | None = Field(default=None, max_length=30)
    item_condition: str | None = Field(default=None, max_length=20)
    item_completeness: str | None = Field(default=None, max_length=20)

    @field_validator("item_condition")
    @classmethod
    def _condition(cls, v: str | None) -> str | None:
        return _check_choice(v, CONDITIONS, "item_condition")

    @field_validator("item_completeness")
    @classmethod
    def _completeness(cls, v: str | None) -> str | None:
        return _check_choice(v, COMPLETENESS, "item_completeness")

    @field_validator("currency_override")
    @classmethod
    def _override(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else None

    @field_validator("number_format")
    @classmethod
    def _format(cls, v: str) -> str:
        return _check_number_format(v) or "auto"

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
            raise ValueError(
                "selectors may only contain name, price, stock, extra, adapter and stock_pattern"
            )
        extra = v.get("extra")
        if extra is not None and (
            not isinstance(extra, dict)
            or len(extra) > _MAX_EXTRA_KEYS
            or not all(isinstance(k, str) and isinstance(s, dict) for k, s in extra.items())
        ):
            raise ValueError("extra must map up to 20 keys to selectors")
        if v.get("stock_pattern") is not None:
            _check_stock_pattern(v["stock_pattern"])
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
    url: str | None = None
    label: str | None = Field(default=None, max_length=200)
    # "" clears the manual currency (back to automatic detection).
    currency_override: str | None = Field(default=None, max_length=3)
    number_format: str | None = None
    # "" clears the value.
    item_condition: str | None = Field(default=None, max_length=20)
    item_completeness: str | None = Field(default=None, max_length=20)

    @field_validator("item_condition")
    @classmethod
    def _condition(cls, v: str | None) -> str | None:
        return _check_choice(v, CONDITIONS, "item_condition")

    @field_validator("item_completeness")
    @classmethod
    def _completeness(cls, v: str | None) -> str | None:
        return _check_choice(v, COMPLETENESS, "item_completeness")

    @field_validator("url")
    @classmethod
    def _url(cls, v: str | None) -> str | None:
        return _check_url(v) if v else None

    @field_validator("currency_override")
    @classmethod
    def _override(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else v

    @field_validator("number_format")
    @classmethod
    def _format(cls, v: str | None) -> str | None:
        return _check_number_format(v)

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
    # How the last currency was decided (override|symbol|jsonld|hint|setting|assumed).
    last_currency_source: str | None = None
    currency_assumed: bool = False
    last_in_stock: bool | None = None
    last_stock_status: str | None = None
    last_stock_quantity: int | None = None
    prev_stock_status: str | None = None
    stock_changed_at: datetime | None = None
    last_stock_source: str | None = None
    last_stock_reason: str | None = None
    label: str | None = None
    currency_override: str | None = None
    number_format: str = "auto"
    config_version: int = 1
    readings_valid_from: datetime | None = None
    item_condition: str | None = None
    item_completeness: str | None = None
    # Editable guess from the shop text (None when nothing was recognised).
    condition_suggestion: dict[str, str] | None = None
    # Shop price vs PriceCharting for the chosen condition (None for PriceCharting's own watch).
    comparison: dict[str, Any] | None = None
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
    # priceCurrency of the page's JSON-LD / meta tags, when the extension found one.
    price_currency: str | None = Field(default=None, max_length=3)
    extra_texts: dict[str, str] | None = None
    resolved_url: str | None = Field(default=None, max_length=2000)

    @field_validator("price_currency")
    @classmethod
    def _price_currency(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else None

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
    stock_status: str | None = None
    stock_quantity: int | None = None
    stock_source: str | None = None
    stock_reason: str | None = None
    currency_source: str | None = None
    config_version: int | None = None
    stale: bool = False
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
    stock_status: str | None = None
    stock_quantity: int | None = None
    extra_prices: dict[str, float | None] | None = None
    reads_count: int = 0
    last_read_at: datetime | None = None
    error: str | None = None
    stale: bool = False


class ConfigVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    version: int
    config: dict[str, Any]
    changed_fields: list[str] | None = None
    created_at: datetime


class ParsePreviewRequest(BaseModel):
    """Texts read from a page (by the extension) to see how the app would interpret them."""

    price_text: str | None = Field(default=None, max_length=200)
    stock_text: str | None = Field(default=None, max_length=300)
    currency_hint: str | None = Field(default=None, max_length=3)
    currency_override: str | None = Field(default=None, max_length=3)
    number_format: str = "auto"
    stock_pattern: dict[str, Any] | None = None

    @field_validator("currency_override", "currency_hint")
    @classmethod
    def _code(cls, v: str | None) -> str | None:
        return _check_currency(v) if v else None

    @field_validator("number_format")
    @classmethod
    def _format(cls, v: str) -> str:
        return _check_number_format(v) or "auto"

    @field_validator("stock_pattern")
    @classmethod
    def _pattern(cls, v: dict[str, Any] | None) -> dict[str, Any] | None:
        if v is not None:
            _check_stock_pattern(v)
        return v


class CompareSettings(BaseModel):
    tolerance_pct: float = Field(ge=0, le=MAX_TOLERANCE_PCT)
