"""Minimal polite Wikipedia/Commons client (cached, <=1 req/s, maxlag, backoff)."""

from __future__ import annotations

import hashlib
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

UA = "hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)"
CACHE = Path(__file__).resolve().parent / ".cache" / "wiki"
_last = [0.0]


def api(host: str, params: dict, *, use_cache: bool = True) -> dict:
    params = {**params, "format": "json", "formatversion": "2", "maxlag": "5"}
    url = f"https://{host}/w/api.php?" + urllib.parse.urlencode(sorted(params.items()))
    key = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".json")
    if use_cache and key.is_file():
        return json.loads(key.read_text(encoding="utf-8"))
    for attempt in range(6):
        wait = 1.05 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                data = json.loads(r.read().decode("utf-8"))
            if "error" in data and data["error"].get("code") == "maxlag":
                time.sleep(5)
                continue
            CACHE.mkdir(parents=True, exist_ok=True)
            key.write_text(json.dumps(data), encoding="utf-8")
            return data
        except Exception:  # noqa: BLE001 - 429/5xx/network: back off
            time.sleep(2 ** attempt)
    raise RuntimeError(f"wikipedia request failed: {url}")


def wikitext(title: str) -> str | None:
    d = api("en.wikipedia.org", {"action": "parse", "page": title, "prop": "wikitext",
                                  "redirects": "1"})
    if "error" in d:
        return None
    return d["parse"]["wikitext"]
