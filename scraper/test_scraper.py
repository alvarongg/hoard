"""Tests for the optional price scraper (no network)."""

from __future__ import annotations

import pytest

from scraper import (
    Config,
    RateLimiter,
    RobotsCache,
    Scraper,
    extract_price,
    host_allowed,
)

JSON_LD = """<html><head><script type="application/ld+json">
{"@type": "Product", "name": "Tetris", "offers": {"@type": "Offer", "price": "12.50",
 "priceCurrency": "USD", "availability": "https://schema.org/InStock"}}
</script></head></html>"""
META = '<meta property="product:price:amount" content="9.99"><meta property="og:price:currency" content="EUR">'


def test_extract_price_from_json_ld_reads_name_price_and_stock() -> None:
    assert extract_price(JSON_LD) == {"name": "Tetris", "price": "12.50 USD", "stock": "InStock"}


def test_extract_price_from_meta_tags_when_no_json_ld() -> None:
    assert extract_price(META)["price"] == "9.99 EUR"


@pytest.mark.parametrize("html", ["", "<html></html>", "<script type='application/ld+json'>{bad</script>"])
def test_extract_price_when_nothing_found_returns_none(html: str) -> None:
    assert extract_price(html)["price"] is None


def test_host_allowed_matches_host_and_subdomains_only_over_http() -> None:
    allowed = frozenset({"shop.example"})
    assert host_allowed("https://shop.example/p/1", allowed)
    assert host_allowed("https://www.shop.example/p/1", allowed)
    assert not host_allowed("https://evilshop.example/p/1", allowed)
    assert not host_allowed("ftp://shop.example/x", allowed)
    assert not host_allowed("https://shop.example/x", frozenset())


def test_config_from_env_parses_allowlist_and_defaults() -> None:
    cfg = Config.from_env({"SCRAPER_ALLOWED_HOSTS": " A.com, b.org ,", "HOARD_API_TOKEN": "t"})
    assert cfg.allowed_hosts == {"a.com", "b.org"} and cfg.min_interval == 10.0


def test_rate_limiter_sleeps_only_for_same_host_within_interval() -> None:
    now = [100.0]
    slept: list[float] = []
    limiter = RateLimiter(10, clock=lambda: now[0], sleep=slept.append)
    limiter.wait("a")
    limiter.wait("b")
    now[0] += 4
    limiter.wait("a")
    assert slept == [6.0]


def _robots(body: str | None, status: int = 200) -> RobotsCache:
    def fetch(url: str) -> tuple[int, str]:
        if body is None:
            raise OSError("down")
        return status, body

    return RobotsCache(fetch)


def test_robots_disallow_rule_blocks_path_and_allows_others() -> None:
    robots = _robots("User-agent: *\nDisallow: /private/")
    assert not robots.allowed("https://s.example/private/x")
    assert robots.allowed("https://s.example/p/1")


def test_robots_missing_file_allows_but_unreadable_or_error_denies() -> None:
    assert _robots("", 404).allowed("https://s.example/p")
    assert not _robots(None).allowed("https://s.example/p")
    assert not _robots("", 500).allowed("https://s.example/p")


def _scraper(cfg_hosts: str, robots: str, pages: dict[str, tuple[int, str]]) -> tuple[Scraper, list]:
    cfg = Config.from_env({"SCRAPER_ALLOWED_HOSTS": cfg_hosts})
    posted: list = []

    def api(method: str, path: str, body: dict | None):
        if method == "GET":
            return WATCHES
        posted.append((path, body))
        return {}

    def fetch(url: str) -> tuple[int, str]:
        return (200, robots) if url.endswith("/robots.txt") else pages[url]

    return Scraper(cfg, fetch, api, RateLimiter(0), RobotsCache(fetch)), posted


WATCHES = [
    {"id": "w1", "url": "https://s.example/p/1", "due": True, "source": None},
    {"id": "w2", "url": "https://s.example/p/2", "due": False, "source": None},
    {"id": "w3", "url": "https://other.example/p/3", "due": True, "source": None},
    {"id": "w4", "url": "https://s.example/p/4", "due": True, "source": "pricecharting"},
    {"id": "w5", "url": "https://s.example/private/5", "due": True, "source": None},
]


def test_run_once_posts_only_due_allowed_robots_ok_non_pricecharting_watches() -> None:
    scraper, posted = _scraper(
        "s.example", "User-agent: *\nDisallow: /private/", {"https://s.example/p/1": (200, JSON_LD)}
    )
    assert scraper.run_once() == 1
    path, body = posted[0]
    assert path == "/extension/watches/w1/observations"
    assert body["ok"] and body["price_text"] == "12.50 USD"


def test_run_once_when_no_allowed_hosts_fetches_nothing() -> None:
    scraper, posted = _scraper("", "", {})
    assert scraper.run_once() == 0 and posted == []


def test_check_reports_errors_for_http_failures_and_missing_price() -> None:
    scraper, _ = _scraper("s.example", "", {"https://s.example/p/1": (503, "")})
    assert scraper.check(WATCHES[0]) == {"ok": False, "error": "HTTP 503"}
    scraper, _ = _scraper("s.example", "", {"https://s.example/p/1": (200, "<html/>")})
    assert scraper.check(WATCHES[0])["ok"] is False
