"""consolevariations.com crawler (authorised by the site, see README) and catalog builder.

Sub-commands::

    python3 -m scripts.gen_catalog.consolevariations crawl  --cache DIR [--brands nintendo,sega,sony,neo-geo]
    python3 -m scripts.gen_catalog.consolevariations status --cache DIR
    python3 -m scripts.gen_catalog.consolevariations build  --cache DIR     # no network

Politeness (robots.txt: ``Crawl-delay: 10``; AI bot names are disallowed): only the
UA ``hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)``, >= 10 s between HTML
requests, <= 1 req/s to the image CDN, backoff on 429/5xx, and an immediate stop
(exit code 3) after repeated 403/captcha. Nothing here tries to evade a block.

Cache layout (resumable, every step skips what is already on disk)::

    DIR/sitemap.xml  DIR/lastmod.json            slug -> sitemap lastmod
    DIR/discover/brand-<brand>.json              platform slugs of the brand
    DIR/discover/platform-<slug>.json            collectible slugs of the platform
    DIR/items/<slug>.json                        parsed item page
    DIR/images/<slug>/<n>.<ext>                   every photo of the item
    DIR/failed.json  DIR/crawl.log
"""

from __future__ import annotations

import argparse
import datetime as dt
import html as htmllib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = "https://consolevariations.com"
UA = "hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)"
HTML_DELAY = 10.5  # robots.txt Crawl-delay: 10
IMG_DELAY = 1.05
DEFAULT_BRANDS = ("nintendo", "sega", "sony", "neo-geo")
BRAND_NAMES = {"nintendo": "Nintendo", "sega": "Sega", "sony": "Sony", "neo-geo": "SNK"}
EXIT_BLOCKED = 3


class Blocked(RuntimeError):
    """Repeated 403 / captcha: stop, never evade."""


# ------------------------------------------------------------------ pure parsers


def _txt(s: str) -> str:
    return re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def parse_sitemap(xml: str) -> dict[str, str]:
    """{collectible slug: lastmod} from sitemap.xml."""
    out = {}
    for m in re.finditer(r"<url><loc>[^<]*/collectibles/([^<]+)</loc>(?:<lastmod>([^<]*)</lastmod>)?", xml):
        out[m.group(1)] = m.group(2) or ""
    return out


def parse_brand(html: str) -> list[str]:
    """Platform slugs linked from /browse/brand/<brand>/platforms."""
    slugs = re.findall(r'href="(?:https://consolevariations\.com)?/database/([a-z0-9-]+)"', html)
    return sorted(set(slugs))


def parse_listing(html: str, platform: str) -> tuple[list[str], int]:
    """(collectible slugs, highest page number linked) of a /database/<platform>[/page-N] page."""
    slugs = list(dict.fromkeys(re.findall(
        r'href="(?:https://consolevariations\.com)?/collectibles/([a-z0-9][a-z0-9-]*)"', html)))
    pages = [int(n) for n in re.findall(r'href="(?:https://consolevariations\.com)?/database/'
                                        + re.escape(platform) + r'/page-(\d+)"', html)]
    return slugs, max(pages, default=1)


def parse_item(html: str, slug: str) -> dict:
    """Extract one collectible page (JSON-LD Product + visible facts). Raises ValueError if absent."""
    prod = crumbs = None
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', html, re.DOTALL):
        try:
            data = json.loads(m.group(1))
        except ValueError:
            continue
        for node in data.get("@graph", [data] if isinstance(data, dict) else []):
            if node.get("@type") == "Product":
                prod = node
            elif node.get("@type") == "BreadcrumbList":
                crumbs = node
    if not prod:
        raise ValueError("no Product JSON-LD")
    props = {p.get("name"): p.get("value") for p in prod.get("additionalProperty", []) if p.get("name")}
    brand = (prod.get("brand") or {}).get("name")
    platform = platform_slug = catalog_brand = None
    for c in (crumbs or {}).get("itemListElement", []):
        item = c.get("item") or ""
        if "/browse/brand/" in item:
            catalog_brand = c.get("name")
        if "/database/" in item:
            platform, platform_slug = c.get("name"), item.rstrip("/").rsplit("/", 1)[-1]
    flat = re.sub(r"\s+", " ", html)
    mtype = re.search(r'<a href="/browse/type/([a-z0-9-]+)"[^>]*>\s*([^<]+?)\s*</a>', flat)
    item_type = mtype.group(1) if mtype else None
    facts = {}
    for m in re.finditer(r"<dt[^>]*>\s*([^<]+?)\s*</dt>\s*<dd[^>]*>\s*(.*?)\s*</dd>", flat):
        facts[_txt(m.group(1))] = _txt(m.group(2))
    more = []
    mi = re.search(r"More Info\s*</p>(.*?)</ul>", flat, re.DOTALL)
    if mi:
        more = [_txt(x) for x in re.findall(r"<li[^>]*>(.*?)</li>", mi.group(1), re.DOTALL) if _txt(x)]
    dates = []
    rd = re.search(r">\s*Release Dates\s*</h2>(.*?)</ul>", flat, re.DOTALL)
    if rd:
        for li in re.findall(r"<li[^>]*>(.*?)</li>", rd.group(1), re.DOTALL):
            spans = [_txt(s) for s in re.findall(r"<span[^>]*>(.*?)</span>", li, re.DOTALL)]
            spans = [s for s in spans if s]
            if spans and not any(ch.isalnum() for ch in spans[0]):  # leading flag emoji
                spans = spans[1:]
            if len(spans) >= 2:
                dates.append({"country": spans[0], "date": spans[1]})
            elif spans:
                dates.append({"country": spans[0], "date": ""})
    imgs: list[str] = []
    gal = re.search(r"images:\s*(\[.*?\])\s*,\s*active", html, re.DOTALL)
    if gal:  # Alpine gallery: every photo of the item, best first
        try:
            imgs = [g["url"] for g in json.loads(htmllib.unescape(gal.group(1))) if g.get("url")]
        except ValueError:
            imgs = []
    if not imgs:  # older markup: numbered files on the item's own CDN folder, then the JSON-LD image
        own = re.compile(r"https://consolevariations\.b-cdn\.net/" + re.escape(slug) + "/" + re.escape(slug)
                         + r"-(\d+)\.webp(?!\?)")
        found = {int(m.group(1)): m.group(0) for m in own.finditer(html)}
        first = prod.get("image")
        if first and own.fullmatch(first):
            found.setdefault(int(own.fullmatch(first).group(1)), first)
        imgs = [found[k] for k in sorted(found)]
        if not imgs and prod.get("image"):
            imgs = [prod["image"]]
    imgs = list(dict.fromkeys(imgs))
    rs = props.get("Rarity Score")
    return {
        "slug": slug,
        "url": prod.get("url") or f"{BASE}/collectibles/{slug}",
        "name": prod.get("name"),
        "description": prod.get("description"),
        "brand": brand,
        "catalog_brand": catalog_brand,
        "platform": platform or facts.get("Platform"),
        "platform_slug": platform_slug,
        "item_type": item_type,
        "rarity_score": int(rs) if rs and str(rs).isdigit() else None,
        "rarity_tier": props.get("Rarity Tier"),
        "properties": props,
        "facts": facts,
        "more_info": more,
        "release_dates": dates,
        "images": imgs,
    }


def is_captcha(status: int, body: str) -> bool:
    low = body[:4000].lower()
    return status == 403 or "captcha" in low or "cf-chl" in low or "attention required" in low


# ----------------------------------------------------------------------- crawler


class Crawler:
    def __init__(self, cache: Path, *, sleep=time.sleep, clock=time.monotonic, opener=None) -> None:
        self.cache = cache
        self._sleep, self._clock = sleep, clock
        self._open = opener or self._urlopen
        self._last_html = self._last_img = -1e9
        self._blocks = 0
        for d in ("discover", "items", "images"):
            (cache / d).mkdir(parents=True, exist_ok=True)

    # -- io helpers
    def log(self, msg: str) -> None:
        line = f"{dt.datetime.now(dt.UTC).strftime('%Y-%m-%dT%H:%M:%SZ')} {msg}"
        with (self.cache / "crawl.log").open("a", encoding="utf-8") as f:
            f.write(line + "\n")
        print(line, flush=True)

    @staticmethod
    def _urlopen(url: str) -> tuple[int, bytes, dict]:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read() or b"", dict(e.headers or {})

    def _wait(self, last: float, delay: float) -> None:
        gap = delay - (self._clock() - last)
        if gap > 0:
            self._sleep(gap)

    def fetch(self, url: str, *, image: bool = False) -> tuple[int, bytes]:
        """Polite GET with backoff on 429/5xx; raises Blocked after repeated 403/captcha."""
        for attempt in range(6):
            self._wait(self._last_img if image else self._last_html, IMG_DELAY if image else HTML_DELAY)
            try:
                status, body, headers = self._open(url)
            except Exception as e:  # noqa: BLE001 - network errors are retried
                status, body, headers = 599, str(e).encode(), {}
            if image:
                self._last_img = self._clock()
            else:
                self._last_html = self._clock()
            text = body[:4000].decode("utf-8", "ignore") if not image else ""
            if status == 403 or (not image and status == 200 and is_captcha(status, text)):
                self._blocks += 1
                self.log(f"BLOCK {status} {url} ({self._blocks} consecutive)")
                if self._blocks >= 3:
                    raise Blocked(f"repeated 403/captcha at {url}")
                self._sleep(60 * self._blocks)
                continue
            if status == 429 or status >= 500:
                retry = headers.get("Retry-After", "")
                wait = int(retry) if retry.isdigit() else 30 * 2 ** attempt
                self.log(f"BACKOFF {status} {url} wait {wait}s")
                self._sleep(min(wait, 900))
                continue
            self._blocks = 0
            return status, body
        raise RuntimeError(f"giving up on {url}")

    # -- phases
    def load_sitemap(self) -> dict[str, str]:
        p = self.cache / "sitemap.xml"
        if not p.is_file() or time.time() - p.stat().st_mtime > 7 * 86400:
            status, body = self.fetch(f"{BASE}/sitemap.xml")
            if status != 200:
                raise RuntimeError(f"sitemap HTTP {status}")
            p.write_bytes(body)
            self.log(f"sitemap fetched ({len(body)} bytes)")
        lm = parse_sitemap(p.read_text(encoding="utf-8"))
        (self.cache / "lastmod.json").write_text(json.dumps(lm), encoding="utf-8")
        return lm

    def discover(self, brands) -> set[str]:
        slugs: set[str] = set()
        for b in brands:
            bp = self.cache / "discover" / f"brand-{b}.json"
            if bp.is_file():
                plats = json.loads(bp.read_text())["platforms"]
            else:
                status, body = self.fetch(f"{BASE}/browse/brand/{b}/platforms")
                if status != 200:
                    self.log(f"brand {b}: HTTP {status}")
                    continue
                plats = parse_brand(body.decode("utf-8", "ignore"))
                bp.write_text(json.dumps({"brand": b, "platforms": plats}), encoding="utf-8")
                self.log(f"brand {b}: {len(plats)} platforms")
            from scripts.gen_catalog.consolevariations_build import PLATFORM_MAP

            keep = [p for p in plats if p in PLATFORM_MAP]  # unmapped platforms are never built
            self.log(f"brand {b}: crawling {len(keep)}/{len(plats)} mapped platforms")
            for plat in keep:
                slugs |= self._discover_platform(plat, b)
        return slugs

    def _discover_platform(self, plat: str, brand: str) -> set[str]:
        pp = self.cache / "discover" / f"platform-{plat}.json"
        if pp.is_file():
            return set(json.loads(pp.read_text())["items"])
        items: list[str] = []
        page, last = 1, 1
        while page <= last:
            url = f"{BASE}/database/{plat}" + (f"/page-{page}" if page > 1 else "")
            status, body = self.fetch(url)
            if status != 200:
                self.log(f"listing {url}: HTTP {status}")
                break
            found, maxp = parse_listing(body.decode("utf-8", "ignore"), plat)
            items += found
            last = max(last, maxp)
            page += 1
        items = list(dict.fromkeys(items))
        pp.write_text(json.dumps({"platform": plat, "brand": brand, "items": items}), encoding="utf-8")
        self.log(f"platform {plat}: {len(items)} items")
        return set(items)

    def failed(self) -> dict:
        p = self.cache / "failed.json"
        return json.loads(p.read_text()) if p.is_file() else {}

    def _mark_failed(self, slug: str, why: str) -> None:
        f = self.failed()
        f[slug] = why
        (self.cache / "failed.json").write_text(json.dumps(f, indent=1), encoding="utf-8")

    def needs_fetch(self, slug: str, lastmod: dict[str, str]) -> bool:
        p = self.cache / "items" / f"{slug}.json"
        if not p.is_file():
            return slug not in self.failed()
        cached = json.loads(p.read_text()).get("lastmod") or ""
        return bool(lastmod.get(slug)) and lastmod[slug] > cached

    def crawl_item(self, slug: str, lastmod: dict[str, str], brands: set[str]) -> None:
        status, body = self.fetch(f"{BASE}/collectibles/{slug}")
        if status != 200:
            self._mark_failed(slug, f"HTTP {status}")
            self.log(f"item {slug}: HTTP {status}")
            return
        try:
            data = parse_item(body.decode("utf-8", "ignore"), slug)
        except ValueError as e:
            self._mark_failed(slug, str(e))
            self.log(f"item {slug}: parse error {e}")
            return
        data["lastmod"] = lastmod.get(slug, "")
        data["fetched_at"] = dt.datetime.now(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        (self.cache / "items" / f"{slug}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1),
                                                            encoding="utf-8")
        self.download_images(slug, data["images"])
        self.log(f"item {slug}: ok ({len(data['images'])} photos)")

    def download_images(self, slug: str, urls: list[str]) -> None:
        d = self.cache / "images" / slug
        for n, url in enumerate(urls, 1):
            ext = re.search(r"\.(webp|jpe?g|png|gif)(?:\?|$)", url, re.IGNORECASE)
            target = d / f"{n}.{ext.group(1).lower() if ext else 'webp'}"
            if any(d.glob(f"{n}.*")):
                continue
            status, body = self.fetch(url, image=True)
            if status == 200 and body:
                d.mkdir(parents=True, exist_ok=True)
                target.write_bytes(body)
            else:
                self.log(f"image {url}: HTTP {status}")

    def run(self, brands, platforms=None) -> int:
        lastmod = self.load_sitemap()
        if platforms:  # scoped run (testing): only these /database/<slug> platforms
            wanted = set()
            for plat in platforms:
                wanted |= self._discover_platform(plat, "scoped")
        else:
            wanted = self.discover(brands)
        todo = [s for s in sorted(wanted) if self.needs_fetch(s, lastmod)]
        self.log(f"items: {len(wanted)} discovered, {len(todo)} to fetch")
        for n, slug in enumerate(todo, 1):
            try:
                self.crawl_item(slug, lastmod, set(brands))
            except RuntimeError as e:  # retries exhausted for one page: record it, keep going
                self._mark_failed(slug, str(e))
                self.log(f"item {slug}: {e}")
            if n % 25 == 0:
                self.log(f"progress {n}/{len(todo)}")
        self.log("crawl complete")
        return 0


def status(cache: Path) -> dict:
    disc = set()
    for p in (cache / "discover").glob("platform-*.json"):
        disc |= set(json.loads(p.read_text())["items"])
    done = {p.stem for p in (cache / "items").glob("*.json")}
    failed = json.loads((cache / "failed.json").read_text()) if (cache / "failed.json").is_file() else {}
    photos = sum(1 for _ in (cache / "images").glob("*/*.*"))
    brands = {p.stem[6:] for p in (cache / "discover").glob("brand-*.json")}
    plats_total = sum(len(json.loads((cache / "discover" / f"brand-{b}.json").read_text())["platforms"])
                      for b in brands)
    plats_done = len(list((cache / "discover").glob("platform-*.json")))
    pending = len(disc - done - set(failed))
    eta_h = (pending * HTML_DELAY + (plats_total - plats_done) * 3 * HTML_DELAY) / 3600
    return {"brands_discovered": sorted(brands), "platforms_done": plats_done, "platforms_total": plats_total,
            "items_discovered": len(disc), "pages_cached": len(done & disc), "pending": pending,
            "failed": len(failed), "photos": photos, "eta_hours_at_10s": round(eta_h, 1)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="consolevariations")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("crawl", "status", "build"):
        p = sub.add_parser(name)
        p.add_argument("--cache", required=True, type=Path)
        if name == "crawl":
            p.add_argument("--brands", default=",".join(DEFAULT_BRANDS))
            p.add_argument("--platforms", default="", help="only these platform slugs (testing)")
        if name == "build":
            p.add_argument("--system", default="all")
    a = ap.parse_args(argv)
    if a.cmd == "status":
        print(json.dumps(status(a.cache), indent=1))
        return 0
    if a.cmd == "build":
        from scripts.gen_catalog import consolevariations_build as cvb

        cvb.build_all(a.cache, a.system)
        return 0
    a.cache.mkdir(parents=True, exist_ok=True)
    c = Crawler(a.cache)
    brands = [b for b in a.brands.split(",") if b]
    try:
        return c.run(brands, [x for x in a.platforms.split(',') if x] or None)
    except Blocked as e:
        c.log(f"STOPPED: {e}")
        return EXIT_BLOCKED


if __name__ == "__main__":
    sys.exit(main())
