"""Syntactic validation of PriceCharting product URLs (never fetches anything)."""

from __future__ import annotations

from urllib.parse import urlsplit

from core.exceptions import ValidationError

ALLOWED_HOSTS = frozenset({"pricecharting.com", "www.pricecharting.com"})
ALLOWED_PATH_PREFIXES = ("/game/", "/console/")
CANONICAL_HOST = "www.pricecharting.com"
MAX_URL_LENGTH = 2000


def normalize_pricecharting_url(raw: str | None) -> str | None:
    """Return the canonical product URL, ``None`` for blank input.

    Only ``https`` URLs on pricecharting.com whose path is ``/game/...`` or
    ``/console/...`` are accepted. Query, fragment, port and credentials are
    rejected or dropped so the stored value cannot redirect elsewhere.
    """
    value = (raw or "").strip()
    if not value:
        return None
    if len(value) > MAX_URL_LENGTH:
        raise ValidationError("PriceCharting URL is too long")
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError as exc:
        raise ValidationError("Invalid PriceCharting URL") from exc
    host = (parts.hostname or "").lower()
    if parts.scheme.lower() != "https" or host not in ALLOWED_HOSTS:
        raise ValidationError("URL must be https://www.pricecharting.com/...")
    if parts.username or parts.password or port not in (None, 443):
        raise ValidationError("URL must not contain credentials or a custom port")
    path = parts.path.rstrip("/")
    if not path.startswith(ALLOWED_PATH_PREFIXES) or len(path.split("/")) < 4:
        raise ValidationError("URL must point to a PriceCharting /game/ or /console/ page")
    return f"https://{CANONICAL_HOST}{path}"
