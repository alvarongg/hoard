"""Photo fallbacks for items without a libretro thumbnail: Wikipedia infobox, then Wikidata.

Rules (CATALOG fallbacks b and c):

- the candidate article is looked up as ``"<title> (video game)"`` then ``"<title>"``;
- it is accepted only if (1) it uses ``{{Infobox video game}}``, (2) the infobox
  ``platforms`` mention the item's platform and (3) its title (without a trailing
  parenthetical) equals the item's title under ``fuzzy.strict_key``;
- the image is the article's ``pageimages`` thumbnail (``box_front``); when the article has
  none, Wikidata ``P18`` / ``P3383`` / ``P154`` of the article's item is used.

Every API answer is cached on disk (``.cache/wikipedia/gameimages.json`` and
``wikidata-images.json``), so the monthly job rebuilds offline and only fetches what is
missing. Requests go through ``wiki.api`` (UA, <= 1 req/s, maxlag, backoff).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import quote

from scripts.gen_catalog import fuzzy, sources, wiki

BATCH = 40
_BAD_TITLE = re.compile(r"[|#<>\[\]{}]")

PLATFORM_RE: dict[str, str] = {
    "nes": r"\bNES\b|Nintendo Entertainment System|Famicom(?! Disk)",
    "fds": r"Disk System",
    "snes": r"Super NES|\bSNES\b|Super Nintendo|Super Famicom",
    "vb": r"Virtual Boy",
    "n64": r"Nintendo 64(?!DD)|\bN64\b",
    "n64dd": r"64DD",
    "gb": r"Game Boy(?! (?:Color|Advance))",
    "gbc": r"Game Boy Color",
    "gba": r"Game Boy Advance",
    "nds": r"Nintendo DS|\bDSi?\b|\bNDS\b",
    "3ds": r"3DS", "n3ds": r"3DS",
    "pokemini": r"Pok[eé]mon Mini",
    "sg1000": r"SG-1000", "sms": r"Master System", "gg": r"Game Gear",
    "genesis": r"Genesis|Mega Drive", "32x": r"32X", "pico": r"\bPico\b",
    "segacd": r"Sega CD|Mega-CD|Mega CD", "saturn": r"Saturn", "dreamcast": r"Dreamcast",
    "neogeo": r"Neo Geo(?! (?:Pocket|CD))", "neogeocd": r"Neo Geo CD",
    "ngp": r"Neo Geo Pocket", "ngpc": r"Neo Geo Pocket",
    "gc": r"GameCube", "wii": r"\bWii\b(?! U)", "wiiu": r"Wii U",
    "switch": r"Nintendo Switch(?! 2)|\bSwitch\b(?! 2)", "switch2": r"Switch 2",
    "psx": (r"PlayStation(?!\s*(?:2|3|4|5|Portable|Vita|Network|Move|VR|Store|Plus|TV))"
            r"|\bPS1\b|PSone|PS one|\bPSX\b"),
    "ps2": r"PlayStation 2|\bPS2\b", "ps3": r"PlayStation 3|\bPS3\b",
    "psp": r"PlayStation Portable|\bPSP\b",
}
_INFOBOX = re.compile(r"\{\{\s*Infobox video game\s*(?=[\n|<])", re.IGNORECASE)
_PLATFORMS = re.compile(r"\|\s*platforms?\s*=(.*?)(?=\n\s*\|\s*[a-z_0-9 ]+=|\n\}\}|\Z)", re.IGNORECASE | re.DOTALL)


def candidate_queries(title: str) -> list[str]:
    if _BAD_TITLE.search(title) or not title.strip() or len(title) > 200 or title.startswith(":"):
        return []
    return [f"{title} (video game)", title]


def platforms_of(section0: str) -> str | None:
    """Raw ``platforms`` value of the video-game infobox in the lead section, else None."""
    if not _INFOBOX.search(section0):
        return None
    m = _PLATFORMS.search(section0)
    return re.sub(r"\s+", " ", m.group(1)).strip()[:600] if m else ""


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def _save(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True), encoding="utf-8")


def _strip_utm(url: str | None) -> str | None:
    return url.split("?", 1)[0] if url else url


def fetch_articles(queries: list[str], cache_dir: Path, *, use_network: bool) -> dict[str, dict | None]:
    """Cached lookup of article records for query titles (see module docstring)."""
    path = cache_dir / "wikipedia" / "gameimages.json"
    store: dict[str, dict | None] = _load(path)
    todo = sorted({q for q in queries if q not in store})
    if not use_network:
        return {q: store.get(q) for q in queries}
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        data = wiki.api("en.wikipedia.org", {
            "action": "query", "prop": "pageimages|pageprops|revisions", "piprop": "thumbnail|name",
            "pilicense": "any", "pithumbsize": "400", "pilimit": "50", "ppprop": "wikibase_item",
            "rvprop": "content", "rvslots": "main", "rvsection": "0",
            "titles": "|".join(batch), "redirects": "1", "converttitles": "1"})
        q = data.get("query", {})
        alias: dict[str, str] = {}
        for entry in (*q.get("normalized", []), *q.get("converted", []), *q.get("redirects", [])):
            alias[entry["from"]] = entry["to"]
        by_title: dict[str, dict] = {}
        for page in q.get("pages", []):
            if page.get("missing") or page.get("invalid"):
                continue
            rev = (page.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", "")
            plats = platforms_of(rev)
            if plats is None:
                by_title[page["title"]] = {"title": page["title"], "infobox": False}
                continue
            by_title[page["title"]] = {
                "title": page["title"], "infobox": True, "platforms": plats,
                "image": _strip_utm((page.get("thumbnail") or {}).get("source")),
                "file": page.get("pageimage"),
                "qid": (page.get("pageprops") or {}).get("wikibase_item"),
            }
        for title in batch:
            cur = title
            for _ in range(4):
                cur = alias.get(cur, cur)
            store[title] = by_title.get(cur)
        _save(path, store)
    return {q: store.get(q) for q in queries}


def accept(rec: dict | None, title: str, part: str) -> bool:
    """Pure check: infobox video game + platform match + same title."""
    pattern = PLATFORM_RE.get(part)
    if not rec or not rec.get("infobox") or not pattern:
        return False
    if not re.search(pattern, rec.get("platforms") or "", re.IGNORECASE):
        return False
    shown = re.sub(r"\s*\([^)]*\)$", "", rec["title"])
    return bool(fuzzy.strict_key(title)) and fuzzy.strict_key(shown) == fuzzy.strict_key(title)


def article_for(title: str, part: str, records: dict[str, dict | None]) -> dict | None:
    for q in candidate_queries(title):
        if accept(records.get(q), title, part):
            return records[q]
    return None


def fetch_wikidata_images(qids: list[str], cache_dir: Path, *, use_network: bool) -> dict[str, str | None]:
    """``qid -> Commons file name`` from P18, else P3383, else P154 (cached)."""
    path = cache_dir / "wikipedia" / "wikidata-images.json"
    store: dict[str, str | None] = _load(path)
    todo = sorted({q for q in qids if q not in store})
    if use_network:
        for i in range(0, len(todo), 50):
            batch = todo[i:i + 50]
            data = wiki.api("www.wikidata.org", {"action": "wbgetentities", "ids": "|".join(batch),
                                                 "props": "claims", "languages": "en"})
            for qid in batch:
                claims = (data.get("entities", {}).get(qid) or {}).get("claims", {})
                name = None
                for prop in ("P18", "P3383", "P154"):
                    for c in claims.get(prop, []):
                        v = (c.get("mainsnak", {}).get("datavalue") or {}).get("value")
                        if isinstance(v, str) and re.search(r"\.(jpe?g|png|webp)$", v, re.IGNORECASE):
                            name = v
                            break
                    if name:
                        break
                store[qid] = name
            _save(path, store)
    return {q: store.get(q) for q in qids}


def commons_image(name: str) -> dict:
    fname = name.replace(" ", "_")
    return {"url": f"https://commons.wikimedia.org/wiki/Special:FilePath/{quote(fname)}?width=400",
            "type": "other", "source": "Wikidata (Wikimedia Commons)",
            "page_url": sources.COMMONS + "File:" + quote(fname, safe="_(),!'")}


def apply(items: list[dict], cache_dir: Path, *, use_network: bool) -> dict[str, int]:
    """Fill ``images`` for items that have none. Returns counters (items by origin)."""
    todo = [i for i in items if not i.get("images")]
    parts = {i["external_id"]: i["external_id"].split(":")[1] for i in todo}
    queries = sorted({q for i in todo if parts[i["external_id"]] in PLATFORM_RE
                      for q in candidate_queries(i["title"])})
    records = fetch_articles(queries, cache_dir, use_network=use_network) if queries else {}
    found: list[tuple[dict, dict]] = []
    for item in todo:
        part = parts[item["external_id"]]
        rec = article_for(item["title"], part, records) if part in PLATFORM_RE else None
        if rec:
            found.append((item, rec))
    need_wd = sorted({r["qid"] for _i, r in found if not r.get("image") and r.get("qid")})
    wd = fetch_wikidata_images(need_wd, cache_dir, use_network=use_network) if need_wd else {}
    counts = {"wikipedia": 0, "wikidata": 0}
    for item, rec in found:
        article_url = sources.wiki_url(rec["title"])
        if rec.get("image"):
            img = {"url": rec["image"], "type": "other" if "flyer" in rec["image"].lower() else "box_front",
                   "source": f"Wikipedia: {rec['title']}"}
            origin = "wikipedia"
        elif wd.get(rec.get("qid") or ""):
            img = commons_image(wd[rec["qid"]])
            origin = "wikidata"
        else:
            continue
        item["images"] = [img]
        item["cover_image_url"] = img["url"]
        item.setdefault("custom_fields", {})["image_match"] = origin
        item.setdefault("sources", []).append(sources.src(f"Wikipedia: {rec['title']}", article_url, "image"))
        sources.add_image_pages(item)
        counts[origin] += 1
    return counts
