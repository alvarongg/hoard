# ruff: noqa: E501
"""Cached, rate-limited HTTP access to Open Library and Google Books (build-time only)."""

from __future__ import annotations

import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

USER_AGENT = "hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)"
CACHE_DIR = Path(__file__).resolve().parents[1] / ".cache" / "books"
MIN_INTERVAL = 1.1  # seconds between network requests (≤ 1 req/s per host)

_last_request = 0.0


def _cache_file(url: str) -> Path:
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:20]
    slug = re.sub(r"[^a-z0-9]+", "-", urllib.parse.urlsplit(url).path.lower()).strip("-")[-40:]
    return CACHE_DIR / f"{slug}-{digest}.json"


def get_json(url: str, *, use_network: bool = True, cache_dir: Path | None = None) -> dict | None:
    """GET ``url`` as JSON with an on-disk cache. Returns None when unavailable.

    404/429/quota errors are not cached; 429 honours Retry-After once.
    """
    global _last_request
    base = cache_dir or CACHE_DIR
    path = base / _cache_file(url).name
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    if not use_network:
        return None
    wait = MIN_INTERVAL - (time.monotonic() - _last_request)
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    for attempt in range(2):
        _last_request = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:  # noqa: S310
                data = json.loads(resp.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt == 0 and "googleapis" not in url:
                time.sleep(min(int(exc.headers.get("Retry-After", "30") or 30), 120))
                continue
            return None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            return None
    else:
        return None
    base.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data
