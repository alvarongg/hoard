"""consolevariations.com parser, crawler politeness, mapping and merge (recorded fixtures, no network)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import consolevariations as cv  # noqa: E402
from scripts.gen_catalog import consolevariations_build as cvb  # noqa: E402
from scripts.gen_catalog import hardware as hw  # noqa: E402

FIX = Path(__file__).resolve().parents[2] / "fixtures" / "consolevariations"
SLUG = "game-boy-color-atomic-purple-pikachu-movie-2000-console"


def _item() -> dict:
    return cv.parse_item((FIX / "item_gbc_pikachu.html").read_text(encoding="utf-8"), SLUG)


def test_parse_item_jsonld_and_html_facts() -> None:
    it = _item()
    assert it["brand"] == "Nintendo" and it["platform"] == "Game Boy Color"
    assert it["platform_slug"] == "game-boy-color" and it["item_type"] == "consoles"
    assert it["rarity_score"] == 100 and it["rarity_tier"] == "Legendary"
    assert it["facts"]["Release Type"] == "Official" and it["facts"]["Limited Edition"] == "Sweepstake"
    assert it["release_dates"] == [{"country": "Japan", "date": "2000"}]
    assert "Shogakukan" in it["more_info"][0]


def test_parse_item_only_own_photos_in_order() -> None:
    imgs = _item()["images"]
    assert [u.rsplit("-", 1)[1] for u in imgs] == ["1.webp", "2.webp", "3.webp"]
    assert all("/Partners/" not in u and "clear-pikachu" not in u for u in imgs)


def test_parse_item_gallery_from_alpine_xdata_and_no_date() -> None:
    ld = ('<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"N","url":"u",'
          '"image":"https://cdn.consolevariations.com/1/a.jpg","brand":{"name":"Nintendo"}}]}</script>')
    gallery = ("<div x-data='{ images: [{\"url\":\"https://cdn.consolevariations.com/1/a.jpg\",\"alt\":\"A\"},"
               "{\"url\":\"https://cdn.consolevariations.com/2/b.webp\",\"alt\":\"B\"}], active: 0, x: 1}'>")
    dates = ('<h2> Release Dates</h2><ul><li><span>\U0001F1EF\U0001F1F5</span><span>Japan</span></li></ul>')
    it = cv.parse_item(f"<html><head>{ld}</head><body>{gallery}{dates}</body></html>", "s")
    assert it["images"] == ["https://cdn.consolevariations.com/1/a.jpg", "https://cdn.consolevariations.com/2/b.webp"]
    assert it["release_dates"] == [{"country": "Japan", "date": ""}]


def test_parse_item_without_product_raises() -> None:
    with pytest.raises(ValueError):
        cv.parse_item("<html><body>nothing</body></html>", "x")


def test_parse_listing_brand_and_sitemap() -> None:
    slugs, last = cv.parse_listing((FIX / "listing_gbc.html").read_text(encoding="utf-8"), "game-boy-color")
    assert len(slugs) == 3 and last == 2 and slugs[0].startswith("nintendo-game-boy-color")
    assert "neo-geo-aes" in cv.parse_brand((FIX / "brand_neo_geo.html").read_text(encoding="utf-8"))
    xml = ('<urlset><url><loc>https://consolevariations.com/collectibles/a-b</loc><lastmod>2026-01-02</lastmod></url>'
           '<url><loc>https://consolevariations.com/blog</loc></url></urlset>')
    assert cv.parse_sitemap(xml) == {"a-b": "2026-01-02"}


def test_captcha_detection() -> None:
    assert cv.is_captcha(403, "") and cv.is_captcha(200, "<title>Attention Required</title>")
    assert not cv.is_captcha(200, "<html>ok</html>")


class FakeNet:
    """Scripted opener + virtual clock so politeness can be asserted without sleeping."""

    def __init__(self, pages: dict[str, tuple[int, bytes]]) -> None:
        self.pages, self.t, self.calls = pages, 0.0, []

    def clock(self) -> float:
        return self.t

    def sleep(self, s: float) -> None:
        self.t += s

    def open(self, url: str):
        self.calls.append((self.t, url))
        return (*self.pages.get(url, (404, b"")), {})


def _crawler(tmp_path: Path, pages: dict) -> tuple[cv.Crawler, FakeNet]:
    net = FakeNet(pages)
    return cv.Crawler(tmp_path, sleep=net.sleep, clock=net.clock, opener=net.open), net


def test_html_requests_are_at_least_10s_apart_and_images_1s(tmp_path: Path) -> None:
    html = (FIX / "item_gbc_pikachu.html").read_bytes()
    pages = {f"{cv.BASE}/collectibles/{SLUG}": (200, html), f"{cv.BASE}/collectibles/other": (200, html)}
    for n in (1, 2, 3):
        pages[f"https://consolevariations.b-cdn.net/{SLUG}/{SLUG}-{n}.webp"] = (200, b"IMG")
    c, net = _crawler(tmp_path, pages)
    c.crawl_item(SLUG, {SLUG: "2026-01-01"}, set())
    c.fetch(f"{cv.BASE}/collectibles/other")
    html_t = [t for t, u in net.calls if "b-cdn" not in u]
    img_t = [t for t, u in net.calls if "b-cdn" in u]
    assert all(b - a >= 10 for a, b in zip(html_t, html_t[1:], strict=False))
    assert all(b - a >= 1 for a, b in zip(img_t, img_t[1:], strict=False)) and len(img_t) == 3
    assert (tmp_path / "images" / SLUG / "3.webp").read_bytes() == b"IMG"
    assert json.loads((tmp_path / "items" / f"{SLUG}.json").read_text())["lastmod"] == "2026-01-01"


def test_resume_skips_cached_unless_lastmod_newer(tmp_path: Path) -> None:
    c, _ = _crawler(tmp_path, {})
    (tmp_path / "items" / "a.json").write_text(json.dumps({"slug": "a", "lastmod": "2026-01-01"}))
    assert not c.needs_fetch("a", {"a": "2026-01-01"})
    assert c.needs_fetch("a", {"a": "2026-02-01"})
    assert c.needs_fetch("b", {})
    c._mark_failed("b", "HTTP 404")
    assert not c.needs_fetch("b", {})


def test_backoff_on_429_then_success(tmp_path: Path) -> None:
    net = FakeNet({})
    seq = iter([(429, b"", {"Retry-After": "7"}), (200, b"ok", {})])
    c = cv.Crawler(tmp_path, sleep=net.sleep, clock=net.clock, opener=lambda u: next(seq))
    assert c.fetch(f"{cv.BASE}/x") == (200, b"ok")
    assert net.t >= 7


def test_repeated_403_stops_without_evading(tmp_path: Path) -> None:
    c, net = _crawler(tmp_path, {f"{cv.BASE}/x": (403, b"denied")})
    with pytest.raises(cv.Blocked):
        c.fetch(f"{cv.BASE}/x")
    assert len(net.calls) == 3  # gives up after 3 blocks, no retry storm
    assert "BLOCK" in (tmp_path / "crawl.log").read_text()


def test_status_counts(tmp_path: Path) -> None:
    c, _ = _crawler(tmp_path, {})
    (tmp_path / "discover" / "brand-nintendo.json").write_text(json.dumps({"platforms": ["p"]}))
    (tmp_path / "discover" / "platform-p.json").write_text(json.dumps({"items": ["a", "b", "c"]}))
    (tmp_path / "items" / "a.json").write_text("{}")
    c._mark_failed("b", "x")
    s = cv.status(tmp_path)
    assert (s["items_discovered"], s["pages_cached"], s["pending"], s["failed"]) == (3, 1, 1, 1)


# ---------------------------------------------------------------- mapping / merge


def test_parse_date_and_regions() -> None:
    assert cvb.parse_date("2000") == (2000, None)
    assert cvb.parse_date("1998-11-21") == (1998, "1998-11-21")
    assert cvb.parse_date("Nov 21, 1998") == (1998, "1998-11-21")
    assert cvb.regions_of({"slug": "x-na", "release_dates": [{"country": "Japan", "date": "1"},
                                                              {"country": "France", "date": "2"}]}) == ["JP", "PAL"]
    assert cvb.regions_of({"slug": "nintendo-gbc-berry-console-jp", "release_dates": []}) == ["JP"]


def test_cv_item_mapping() -> None:
    row = cvb.cv_item(_item(), "gameboy", "Game Boy Color", "console", hw.PLATFORMS["gameboy"])
    cf = row["custom_fields"]
    assert row["rarity"] == "Legendary" and cf["rarity_score"] == 100 and cf["rarity_tier"] == "Legendary"
    assert row["variation_details"].startswith("Rareza: Legendary — 100/100")
    assert row["region"] == "JP" and row["release_year"] == 2000 and row["release_date"] is None
    assert row["production_run"] == 1 and row["is_limited_edition"] is True
    assert cf["source_url"].endswith(SLUG) and cf["release_dates"] == {"Japan": "2000"}
    assert row["images"][0]["source"] == "consolevariations.com" and len(row["images"]) == 3
    assert row["cover_image_url"] == row["images"][0]["url"]
    assert row["variation"] == "Atomic Purple Pikachu Movie 2000"
    assert row["_external_id"] == f"cv:{SLUG}"


def _cvrow(slug: str, name: str, region: str) -> dict:
    it = {"slug": slug, "url": f"https://consolevariations.com/collectibles/{slug}", "name": name,
          "brand": "Nintendo", "platform": "Game Boy Color", "release_dates": [], "images": [], "facts": {},
          "more_info": [], "rarity_tier": "Common", "rarity_score": 10}
    row = cvb.cv_item(it, "gameboy", "Game Boy Color", "console", hw.PLATFORMS["gameboy"])
    row["region"] = region
    return row


def _curated(model: str, code: str, region: str, color: str, **extra) -> dict:
    (row,) = hw.curated_items("gameboy", hw.PLATFORMS["gameboy"], {"ref": "u", "rows": [
        {"model": model, "c": code, "r": region, "col": color, "y": 1998, **extra}]})
    return row


def test_merge_matches_by_colour_and_region_and_flags_unverified() -> None:
    berry = _cvrow("gbc-berry-jp", "Nintendo Game Boy Color Berry Console [JP]", "JP")
    grape = _cvrow("gbc-grape-jp", "Nintendo Game Boy Color Grape Console [JP]", "JP")
    kiwi = _curated("Game Boy Color", "CGB-001", "NA", "Kiwi")
    kiwi["custom_fields"]["wikipedia_verified"] = True
    out, st = cvb.merge_cv([berry, grape], [
        _curated("Game Boy Color", "CGB-001", "JP", "Berry"),          # matches CV berry -> merged
        _curated("Game Boy Color", "CGB-001", "NA", "Teal"),           # no CV item, unconfirmed
        kiwi])
    assert st["merged"] == 1 and len(out) == 4
    assert berry["custom_fields"]["model_number"] == "CGB-001" and berry["custom_fields"]["curated_match"] == "curated"
    flags = {i["custom_fields"].get("color"): i["custom_fields"].get("unverified") for i in out[2:]}
    assert flags == {"Teal": True, "Kiwi": None}
    assert st["unverified"] == 1 and st["kept_curated"] == 2


def test_merge_ambiguous_keeps_both_with_possible_duplicate() -> None:
    a = _cvrow("gbc-berry-jp", "Nintendo Game Boy Color Berry Console [JP]", "JP")
    b = _cvrow("gbc-berry-jp-2", "Nintendo Game Boy Color Berry Console [JP] Variant", "JP")
    out, st = cvb.merge_cv([a, b], [_curated("Game Boy Color", "CGB-001", "JP", "Berry")])
    assert len(out) == 3 and st["possible_duplicates"] == 1
    assert out[2]["custom_fields"]["possible_duplicate_of"] in ("cv:gbc-berry-jp", "cv:gbc-berry-jp-2")


def test_platform_map_targets_known_catalogs_and_load_cache_skips(tmp_path: Path) -> None:
    assert {pid for pid, _ in cvb.PLATFORM_MAP.values()} <= set(hw.PLATFORMS)
    (tmp_path / "items").mkdir()
    base = _item()
    for name, mod in (("ok", {}), ("atari", {"brand": "Atari", "catalog_brand": "Atari"}),
                      ("unmapped", {"platform_slug": "playdia"}), ("proto", {"item_type": "prototypes"}),
                      ("acc", {"item_type": "controllers"})):
        (tmp_path / "items" / f"{name}.json").write_text(json.dumps({**base, **mod}))
    items, skipped = cvb.load_cache(tmp_path)
    assert len(items) == 2  # console + controller
    assert skipped["other_brand"] == 1 and skipped["unmapped_platform"] == {"playdia": 1}
    assert skipped["type_skipped"] == {"prototypes": 1}


def test_finalize_accessory_and_cv_catalog_ids() -> None:
    row = cvb.cv_item(_item(), "gameboy", "Game Boy Color", "console", hw.PLATFORMS["gameboy"])
    doc = hw.finalize("gameboy", hw.PLATFORMS["gameboy"], [row], kind="accessory", cv=True, version="1.1.0")
    cat = doc["catalog"]
    assert cat["id"] == "acc-gameboy" and cat["kind"] == "accessory"
    assert cat["components"][0]["key"] == "accessory"
    assert cat["target_sub_category"]["sub_category"] == "Game Boy"
    assert doc["items"][0]["external_id"] == f"cv:{SLUG}" and doc["items"][0]["rarity"] == "Legendary"
