"""Pure, syntactic classification of external links (never fetches anything)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

from core.exceptions import ValidationError

MAX_URL_LENGTH = 2000
ALLOWED_SCHEMES = ("http", "https")
LINK_KINDS = ("manual", "diagram", "video", "purchase", "other")
PROVIDER_YOUTUBE = "youtube"
PROVIDER_VIMEO = "vimeo"
PROVIDER_WEB = "web"

YOUTUBE_HOSTS = frozenset(
    {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be",
     "youtube-nocookie.com", "www.youtube-nocookie.com"}
)
VIMEO_HOSTS = frozenset({"vimeo.com", "www.vimeo.com", "player.vimeo.com"})
STORE_DOMAINS = (
    "amazon", "mercadolibre", "mercadolivre", "ebay", "aliexpress", "temu", "walmart",
    "bestbuy", "etsy", "newegg", "digikey", "mouser", "farnell", "banggood",
)
YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
YOUTUBE_PATH_PREFIXES = ("shorts", "embed", "live", "v")
MANUAL_RE = re.compile(r"manual|handbook|instruction|guia|guía", re.IGNORECASE)
DIAGRAM_RE = re.compile(r"diagram|schematic|esquema|wiring|pinout", re.IGNORECASE)


@dataclass(frozen=True)
class LinkInfo:
    """Result of classifying a URL."""

    url: str
    provider: str
    video_id: str | None
    suggested_kind: str
    host: str


def _parse(url: str):
    value = (url or "").strip()
    if not value:
        raise ValidationError("URL is required")
    if len(value) > MAX_URL_LENGTH:
        raise ValidationError("URL is too long")
    try:
        parts = urlsplit(value)
        parts.port  # noqa: B018 - raises ValueError on an invalid port
    except ValueError as exc:
        raise ValidationError("Invalid URL") from exc
    if parts.scheme.lower() not in ALLOWED_SCHEMES or not parts.hostname:
        raise ValidationError("URL must be http or https with a host")
    if parts.username or parts.password:
        raise ValidationError("URL must not contain credentials")
    return value, parts


def _youtube_id(host: str, parts) -> str | None:
    segments = [s for s in parts.path.split("/") if s]
    candidate: str | None = None
    if host.endswith("youtu.be"):
        candidate = segments[0] if segments else None
    elif parts.path == "/watch" or parts.path.startswith("/watch"):
        candidate = (parse_qs(parts.query).get("v") or [None])[0]
    elif len(segments) >= 2 and segments[0] in YOUTUBE_PATH_PREFIXES:
        candidate = segments[1]
    if candidate and YOUTUBE_ID_RE.match(candidate):
        return candidate
    return None


def _kind_from_web(host: str, parts) -> str:
    labels = host.split(".")
    if any(label in STORE_DOMAINS or label.startswith(("amazon", "mercadolibre"))
           for label in labels):
        return "purchase"
    path = parts.path.lower()
    if path.endswith(".pdf") or MANUAL_RE.search(path):
        return "manual"
    if DIAGRAM_RE.search(path):
        return "diagram"
    return "other"


def classify_url(url: str) -> LinkInfo:
    """Validate ``url`` syntactically and detect provider, video id and suggested kind."""
    value, parts = _parse(url)
    host = parts.hostname.lower()
    if host in YOUTUBE_HOSTS:
        return LinkInfo(value, PROVIDER_YOUTUBE, _youtube_id(host, parts), "video", host)
    if host in VIMEO_HOSTS:
        return LinkInfo(value, PROVIDER_VIMEO, None, "video", host)
    return LinkInfo(value, PROVIDER_WEB, None, _kind_from_web(host, parts), host)
