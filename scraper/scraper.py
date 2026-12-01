"""Optional price scraper for H.O.A.R.D. (standard library only).

Runs as a separate container (docker compose profile ``scraper``, off by default).
The core app never depends on it. It reads the enabled price watches through the
extension API, fetches each page politely and posts the price it finds:

* only hosts in ``SCRAPER_ALLOWED_HOSTS`` (empty list = nothing is fetched);
* ``robots.txt`` is honoured (unreadable robots = do not fetch);
* at most one request per host every ``SCRAPER_MIN_INTERVAL_SECONDS``;
* ``http(s)`` only, no redirects to other hosts, capped response size.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from collections.abc import Callable
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import Any

log = logging.getLogger("hoard.scraper")

USER_AGENT = "HoardPriceScraper/1.0 (+self-hosted; respects robots.txt)"
ROBOTS_TTL_SECONDS = 3600
Fetcher = Callable[[str], tuple[int, str]]


@dataclass(frozen=True)
class Config:
    api_url: str
    api_token: str
    allowed_hosts: frozenset[str]
    min_interval: float = 10.0
    poll_seconds: int = 900
    max_bytes: int = 2_000_000
    user_agent: str = USER_AGENT

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> Config:
        e = env if env is not None else dict(os.environ)
        hosts = {h.strip().lower() for h in e.get("SCRAPER_ALLOWED_HOSTS", "").split(",")}
        return cls(
            api_url=e.get("HOARD_API_URL", "http://backend:8000").rstrip("/"),
            api_token=e.get("HOARD_API_TOKEN", ""),
            allowed_hosts=frozenset(h for h in hosts if h),
            min_interval=float(e.get("SCRAPER_MIN_INTERVAL_SECONDS", "10")),
            poll_seconds=int(e.get("SCRAPER_POLL_SECONDS", "900")),
            max_bytes=int(e.get("SCRAPER_MAX_BYTES", "2000000")),
        )


def host_allowed(url: str, allowed: frozenset[str]) -> bool:
    """True for http(s) URLs whose host (or a parent domain) is in the allowlist."""
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or not host:
        return False
    return any(host == a or host.endswith("." + a) for a in allowed)


class RateLimiter:
    """At most one request per host every ``min_interval`` seconds."""

    def __init__(
        self,
        min_interval: float,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._gap, self._clock, self._sleep = min_interval, clock, sleep
        self._last: dict[str, float] = {}

    def wait(self, host: str) -> None:
        last = self._last.get(host)
        if last is not None:
            remaining = self._gap - (self._clock() - last)
            if remaining > 0:
                self._sleep(remaining)
        self._last[host] = self._clock()


@dataclass
class RobotsCache:
    """robots.txt per origin, cached for an hour."""

    fetch: Fetcher
    user_agent: str = USER_AGENT
    clock: Callable[[], float] = time.monotonic
    _cache: dict[str, tuple[float, urllib.robotparser.RobotFileParser | None]] = field(
        default_factory=dict
    )

    def allowed(self, url: str) -> bool:
        parts = urllib.parse.urlparse(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        cached = self._cache.get(origin)
        if cached is None or self.clock() - cached[0] > ROBOTS_TTL_SECONDS:
            cached = (self.clock(), self._load(origin))
            self._cache[origin] = cached
        parser = cached[1]
        return parser is not None and parser.can_fetch(self.user_agent, url)

    def _load(self, origin: str) -> urllib.robotparser.RobotFileParser | None:
        parser = urllib.robotparser.RobotFileParser()
        try:
            status, body = self.fetch(f"{origin}/robots.txt")
        except OSError:
            return None  # unreadable: be conservative
        if status == 404 or status == 410:
            parser.parse([])  # no robots.txt: everything allowed
        elif 200 <= status < 300:
            parser.parse(body.splitlines())
        else:
            return None
        return parser


# ----------------------------- price extraction -----------------------------


class _PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.json_ld: list[str] = []
        self.meta: dict[str, str] = {}
        self._in_ld = False
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: (v or "") for k, v in attrs}
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_ld, self._buf = True, []
        elif tag == "meta":
            key = (a.get("property") or a.get("itemprop") or a.get("name") or "").lower()
            if key and "content" in a:
                self.meta.setdefault(key, a["content"])

    def handle_data(self, data: str) -> None:
        if self._in_ld:
            self._buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._in_ld:
            self.json_ld.append("".join(self._buf))
            self._in_ld = False


def _walk(node: Any) -> Any:
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value)


def _offer_text(offer: dict[str, Any]) -> str | None:
    price = offer.get("price") or offer.get("lowPrice")
    if price in (None, ""):
        return None
    return f"{price} {offer.get('priceCurrency', '')}".strip()


def _in_stock(offer: dict[str, Any]) -> str | None:
    availability = str(offer.get("availability", ""))
    return availability.rsplit("/", 1)[-1] or None


def extract_price(html: str) -> dict[str, str | None]:
    """Read name, price and stock from schema.org JSON-LD or product meta tags."""
    page = _PageParser()
    page.feed(html)
    name: str | None = None
    for raw in page.json_ld:
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        for node in _walk(data):
            offers = node.get("offers")
            if not offers:
                continue
            name = name or (node.get("name") if isinstance(node.get("name"), str) else None)
            for offer in offers if isinstance(offers, list) else [offers]:
                text = _offer_text(offer) if isinstance(offer, dict) else None
                if text:
                    return {"name": name, "price": text, "stock": _in_stock(offer)}
    amount = page.meta.get("product:price:amount") or page.meta.get("og:price:amount")
    amount = amount or page.meta.get("price")
    if amount and re.search(r"\d", amount):
        currency = page.meta.get("product:price:currency") or page.meta.get("og:price:currency")
        return {
            "name": page.meta.get("og:title"),
            "price": f"{amount} {currency or ''}".strip(),
            "stock": page.meta.get("product:availability") or page.meta.get("og:availability"),
        }
    return {"name": None, "price": None, "stock": None}


# ----------------------------- HTTP + main loop -----------------------------


class _SameHostRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        if urllib.parse.urlparse(newurl).hostname != urllib.parse.urlparse(req.full_url).hostname:
            raise urllib.error.HTTPError(newurl, code, "cross-host redirect refused", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def make_fetcher(cfg: Config) -> Fetcher:
    opener = urllib.request.build_opener(_SameHostRedirect)

    def fetch(url: str) -> tuple[int, str]:
        req = urllib.request.Request(url, headers={"User-Agent": cfg.user_agent})  # noqa: S310
        try:
            with opener.open(req, timeout=30) as resp:
                return resp.status, resp.read(cfg.max_bytes).decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            return exc.code, ""

    return fetch


def api_call(cfg: Config, method: str, path: str, body: dict | None = None) -> Any:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(  # noqa: S310
        f"{cfg.api_url}/api{path}",
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {cfg.api_token}",
            "Content-Type": "application/json",
            "User-Agent": cfg.user_agent,
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310
        return json.loads(resp.read() or "null")


@dataclass
class Scraper:
    cfg: Config
    fetch: Fetcher
    api: Callable[[str, str, dict | None], Any]
    limiter: RateLimiter
    robots: RobotsCache

    def check(self, watch: dict[str, Any]) -> dict[str, Any] | None:
        """Return the observation to post, or None when the watch is skipped."""
        url = watch["url"]
        if watch.get("source") == "pricecharting" or not watch.get("due"):
            return None
        if not host_allowed(url, self.cfg.allowed_hosts):
            log.info("skip %s: host not in allowlist", url)
            return None
        if not self.robots.allowed(url):
            log.info("skip %s: disallowed by robots.txt", url)
            return None
        self.limiter.wait(urllib.parse.urlparse(url).hostname or "")
        try:
            status, html = self.fetch(url)
        except OSError as exc:
            return {"ok": False, "error": f"fetch failed: {exc}"[:500]}
        if status != 200:
            return {"ok": False, "error": f"HTTP {status}"}
        found = extract_price(html)
        if not found["price"]:
            return {"ok": False, "error": "no price found (needs JSON-LD or meta tags)"}
        return {
            "ok": True,
            "name_text": found["name"],
            "price_text": found["price"],
            "stock_text": found["stock"],
            "resolved_url": url,
        }

    def run_once(self) -> int:
        """Check every due watch once. Returns the number of observations posted."""
        posted = 0
        for watch in self.api("GET", "/extension/watches", None):
            observation = self.check(watch)
            if observation is None:
                continue
            self.api("POST", f"/extension/watches/{watch['id']}/observations", observation)
            posted += 1
        return posted


def build(cfg: Config) -> Scraper:
    fetch = make_fetcher(cfg)
    return Scraper(
        cfg,
        fetch,
        lambda method, path, body: api_call(cfg, method, path, body),
        RateLimiter(cfg.min_interval),
        RobotsCache(fetch, cfg.user_agent),
    )


def main() -> None:  # pragma: no cover - process entrypoint
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    cfg = Config.from_env()
    if not cfg.allowed_hosts or not cfg.api_token:
        raise SystemExit("Set SCRAPER_ALLOWED_HOSTS and HOARD_API_TOKEN to use the scraper")
    scraper = build(cfg)
    while True:
        try:
            log.info("posted %d observations", scraper.run_once())
        except (OSError, ValueError):
            log.warning("cycle failed", exc_info=True)
        time.sleep(cfg.poll_seconds)


if __name__ == "__main__":  # pragma: no cover
    main()
