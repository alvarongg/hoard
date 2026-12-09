"""Build catalog items from Wikipedia "List of ... games" tables (wikitext).

Used for platforms without No-Intro/Redump DATs: Wii U, Switch, Switch 2 and
Neo Geo AES/MVS. Network rules (Wikimedia API etiquette): identifying
``User-Agent``, at most one request per 1.5 s, ``maxlag=5`` and backoff on
429/5xx. Everything is cached on disk; the app never calls Wikipedia.

Per-page conventions handled here:

- ``wiiu``: physical releases carry a ``{{dagger}}`` after the title.
- ``switch``: digital-only rows carry a ``D`` badge in the "Options" column.
- ``switch2``: the table has no physical/digital column and does not mark
  Game-Key Cards, so no row is flagged (reported in the README and the output).
- ``neogeo``: columns MVS / AES / CD; only MVS/AES cartridges are kept (the CD
  releases belong to the ``neogeocd`` Redump catalog).
"""

from __future__ import annotations

import datetime as _dt
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

from scripts.gen_catalog import covers, pricecharting, sources

API = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "hoard-catalog-generator/1.0 (alvarogarciainfo@gmail.com)"
MIN_INTERVAL = 1.5
_GROUP_NS = uuid.UUID("6f1d9a52-6a57-4f4a-9a3d-6c1e2b7f0a11")
_last_call = 0.0

SWITCH_PAGES = [
    "List of Nintendo Switch games (0–9)",
    "List of Nintendo Switch games (A–Am)",
    "List of Nintendo Switch games (An–Az)",
    "List of Nintendo Switch games (B)",
    "List of Nintendo Switch games (C–G)",
    "List of Nintendo Switch games (H–P)",
    "List of Nintendo Switch games (Q–Z)",
]
PAGES = {
    "wiiu": ["List of Wii U games"],
    "switch": SWITCH_PAGES,
    "switch2": ["List of Nintendo Switch 2 games"],
    "neogeo": ["List of Neo Geo games"],
}


# ----------------------------- network -----------------------------


def _api_get(params: dict[str, str]) -> dict:
    """GET the MediaWiki API honouring rate limit, maxlag and backoff."""
    global _last_call  # noqa: PLW0603
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2", "maxlag": "5"})
    last: Exception | None = None
    for attempt in range(6):
        wait = MIN_INTERVAL - (time.monotonic() - _last_call)
        if wait > 0:
            time.sleep(wait)
        _last_call = time.monotonic()
        try:
            req = urllib.request.Request(f"{API}?{query}", headers={"User-Agent": USER_AGENT})  # noqa: S310
            with urllib.request.urlopen(req, timeout=120) as resp:  # noqa: S310
                data = json.loads(resp.read())
            if isinstance(data, dict) and data.get("error", {}).get("code") == "maxlag":
                time.sleep(5 * (attempt + 1))
                continue
            return data
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code not in (429, 500, 502, 503, 504):
                raise
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last = exc
        time.sleep(4 * (2 ** attempt))
    raise RuntimeError(f"Wikipedia API failed: {last}")


def _slug(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")


def fetch_wikitext(page: str, cache_dir: Path, *, use_network: bool) -> str:
    cache = cache_dir / "wikipedia" / f"{_slug(page)}.wikitext"
    if cache.is_file():
        return cache.read_text(encoding="utf-8")
    if not use_network:
        raise FileNotFoundError(f"no wikitext cache for {page}")
    data = _api_get({"action": "parse", "page": page, "prop": "wikitext", "redirects": "1"})
    text = data["parse"]["wikitext"]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(text, encoding="utf-8")
    return text


def _strip_utm(url: str | None) -> str | None:
    return url.split("?", 1)[0] if url else url


def image_type(url: str) -> str:
    """Infobox art is a box/cover, except arcade flyers (Neo Geo) which are ``other``."""
    return "other" if "flyer" in url.lower() else "box_front"


def fetch_page_images(
    titles: list[str], cache_dir: Path, *, use_network: bool, size: int = 400
) -> dict[str, str | None]:
    """``prop=pageimages`` (infobox image) for article titles, 50 per request."""
    cache = cache_dir / "wikipedia" / "pageimages.json"
    store: dict[str, str | None] = json.loads(cache.read_text(encoding="utf-8")) if cache.is_file() else {}
    todo = sorted({t for t in titles if t not in store})
    if todo and not use_network:
        return {t: store.get(t) for t in titles}
    for i in range(0, len(todo), 50):
        batch = todo[i:i + 50]
        data = _api_get({
            "action": "query", "prop": "pageimages", "piprop": "thumbnail", "pilicense": "any", "pithumbsize": str(size),
            "titles": "|".join(batch), "redirects": "1", "converttitles": "1",
        })
        q = data.get("query", {})
        alias: dict[str, str] = {}
        for entry in (*q.get("normalized", []), *q.get("redirects", []), *q.get("converted", [])):
            alias[entry["from"]] = entry["to"]
        by_title = {
            p["title"]: _strip_utm((p.get("thumbnail") or {}).get("source")) for p in q.get("pages", [])
        }
        for title in batch:
            cur = title
            for _ in range(4):
                cur = alias.get(cur, cur)
            store[title] = by_title.get(cur)
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(store, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    return {t: store.get(t) for t in titles}


# ----------------------------- wikitext parsing -----------------------------

_COMMENT = re.compile(r"<!--.*?-->", re.S)
_REF = re.compile(r"<ref\b[^>/]*?/>|<ref\b[^>]*>.*?</ref>", re.S | re.I)
_SUP = re.compile(r"<sup\b[^>]*>.*?</sup>", re.S | re.I)
_TAGS = re.compile(r"</?(?:span|small|br|sup|sub|nowiki|div|big)\b[^>]*>", re.I)
_TEMPLATE = re.compile(r"\{\{([^{}]*)\}\}")
_LINK = re.compile(r"\[\[([^\[\]|]*)(?:\|([^\[\]]*))?\]\]")
_MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august",
     "september", "october", "november", "december"], 1)}
_EMPTY_TEMPLATES = {"unreleased", "n/a", "na", "tba", "tbd", "unknown", "cancelled", "dash", "—"}


def strip_noise(text: str) -> str:
    text = re.sub(r"<br\s*/?>", " / ", _COMMENT.sub("", text), flags=re.I)
    return _TAGS.sub("", _SUP.sub("", _REF.sub("", text)))


def _template(m: re.Match[str]) -> str:
    parts = m.group(1).split("|")
    name = parts[0].strip().lower()
    args = [p.strip() for p in parts[1:]]
    pos = [a for a in args if "=" not in a.split("[[")[0] or a.startswith("''")]
    if name in ("dts", "start date", "release date"):
        nums = [a for a in pos if a.isdigit()]
        return "-".join(nums[:1] + [n.zfill(2) for n in nums[1:3]])
    if name in _EMPTY_TEMPLATES:
        return "TBA" if name in ("tba", "tbd") else ""
    if name == "dagger":
        return "†"
    if name in ("hlist", "plainlist", "flatlist", "ubl"):
        return ", ".join(pos)
    if name == "sort":
        return pos[-1] if pos else ""
    if name in ("efn", "refn", "notetag", "sfn", "cite web", "cite news", "citation needed", "cn"):
        return ""
    if name == "vgr":  # {{vgr|WW|Publisher|JP|Other}}: region/value pairs
        names = [n for n in pos[1::2] if n]
        return ", ".join(dict.fromkeys(names))
    if name == "abbr":
        return pos[0] if pos else ""
    return pos[0] if pos else ""  # va, nowrap, lang, ...


def clean_text(text: str) -> str:
    """Wikitext cell -> plain text (links, templates, quotes and entities removed)."""
    text = strip_noise(text)
    for _ in range(8):
        new = _TEMPLATE.sub(_template, text)
        if new == text:
            break
        text = new
    text = _LINK.sub(lambda m: (m.group(2) if m.group(2) is not None else m.group(1)).strip(), text)
    text = re.sub(r"\[\[|\]\]", "", text)  # unresolved nested links leave a stray marker
    text = re.sub(r"'{2,}", "", text)
    text = html.unescape(text).replace("\xa0", " ")
    text = re.sub(r"\s+", " ", text)
    return text.strip(" ,;\u2020*")


def first_link(text: str) -> tuple[str | None, str]:
    """``(target, display)`` of the first wikilink in a raw cell, ignoring templates' wrapper."""
    m = _LINK.search(strip_noise(text))
    if not m:
        return None, ""
    return m.group(1).strip(), (m.group(2) or m.group(1)).strip()


def parse_date(text: str, *, today: _dt.date | None = None) -> tuple[str | None, int | None]:
    """``(iso_date_or_None, year_or_None)``; ISO only when day, month and year are known."""
    text = text.strip()
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        return text, int(m.group(1))
    m = re.fullmatch(r"([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})", text)
    if m and m.group(1).lower() in _MONTHS:
        return f"{int(m.group(3)):04d}-{_MONTHS[m.group(1).lower()]:02d}-{int(m.group(2)):02d}", int(m.group(3))
    m = re.fullmatch(r"(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})", text)
    if m and m.group(2).lower() in _MONTHS:
        return f"{int(m.group(3)):04d}-{_MONTHS[m.group(2).lower()]:02d}-{int(m.group(1)):02d}", int(m.group(3))
    m = re.search(r"\b(19|20)\d{2}\b", text)
    return None, int(m.group(0)) if m else None


def _split_cells(line: str, sep: str) -> list[str]:
    """Split a table line on ``||`` / ``!!`` outside ``[[ ]]`` and ``{{ }}``."""
    cells, buf, depth, i = [], "", 0, 0
    while i < len(line):
        two = line[i:i + 2]
        if two in ("[[", "{{"):
            depth += 1
            buf += two
            i += 2
        elif two in ("]]", "}}"):
            depth = max(0, depth - 1)
            buf += two
            i += 2
        elif depth == 0 and line[i:i + 2] == sep:
            cells.append(buf)
            buf = ""
            i += 2
        else:
            buf += line[i]
            i += 1
    cells.append(buf)
    return cells


def _drop_attrs(cell: str) -> str:
    """``scope="row"|''Title''`` -> ``''Title''`` (a single ``|`` outside links/templates)."""
    depth, i = 0, 0
    while i < len(cell):
        two = cell[i:i + 2]
        if two in ("[[", "{{"):
            depth += 1
            i += 2
            continue
        if two in ("]]", "}}"):
            depth = max(0, depth - 1)
            i += 2
            continue
        if cell[i] == "|" and depth == 0:
            head = cell[:i]
            if "=" in head and "[[" not in head and "{{" not in head:
                return cell[i + 1:]
            return cell
        i += 1
    return cell


def parse_tables(wikitext: str) -> list[list[dict[str, Any]]]:
    """Every ``{| ... |}`` table as rows ``{"header": bool, "cells": [raw, ...]}``."""
    text = _COMMENT.sub("", wikitext)
    tables: list[list[dict[str, Any]]] = []
    depth = 0
    rows: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    for line in text.split("\n"):
        stripped = line.strip()
        if stripped.startswith("{|"):
            depth += 1
            if depth == 1:
                rows, cur = [], None
            continue
        if stripped.startswith("|}"):
            depth -= 1
            if depth == 0:
                tables.append(rows)
            continue
        if depth != 1:
            continue  # nested tables are ignored
        if stripped.startswith("|-"):
            cur = None
            continue
        if stripped.startswith("|+"):
            continue
        if stripped[:1] in ("|", "!"):
            is_header = stripped[0] == "!"
            body = stripped[1:]
            cells = [_drop_attrs(c) for c in _split_cells(body, "!!" if is_header else "||")]
            if cur is None:
                cur = {"header": is_header, "cells": []}
                rows.append(cur)
            cur["cells"].extend(cells)
        elif cur is not None and cur["cells"]:
            cur["cells"][-1] += "\n" + line  # continuation of a multi-line cell
    return tables


def find_table(wikitext: str) -> list[dict[str, Any]]:
    """The games table: the one with ``id="softwarelist"`` (or the biggest)."""
    tables = parse_tables(wikitext)
    marked = [t for t, raw in zip(tables, _table_heads(wikitext), strict=False) if "softwarelist" in raw]
    pool = marked or tables
    return max(pool, key=len) if pool else []


def _table_heads(wikitext: str) -> list[str]:
    return [line for line in _COMMENT.sub("", wikitext).split("\n") if line.strip().startswith("{|")]


# ----------------------------- rows -> items -----------------------------


def _data_rows(table: list[dict[str, Any]]) -> list[list[str]]:
    """Rows with a title: a leading header cell (``!``) or leading ``|`` cell.

    Header-only rows (column titles) are those with every cell a header and no data.
    """
    out = []
    for i, row in enumerate(table):
        cells = row["cells"]
        if not cells:
            continue
        if row["header"] and (len(cells) <= 7 and all(("scope=\"col" in c or not c.strip()) for c in cells)):
            continue
        if row["header"] and i < 3 and "Title" in clean_text(cells[0]):
            continue
        out.append(cells)
    return out


def _regions(dates: dict[str, str | None]) -> str | None:
    mapping = {"JP": "JP", "NA": "NA", "AU": "PAL", "EU": "PAL"}
    found: list[str] = []
    for key, val in dates.items():
        reg = mapping.get(key)
        if val and reg and reg not in found:
            found.append(reg)
    return "/".join(found) or None


def link_ok_for_image(target: str | None, display: str) -> bool:
    """Only trust the infobox image when the link is the game's own article."""
    if not target or "#" in target:
        return False
    base = covers.normalize_title(re.sub(r"\s*\([^)]*\)$", "", target))
    shown = covers.normalize_title(display)
    return bool(base) and (shown == base or shown.startswith(base))


def _item(
    cfg: dict[str, Any], title_cell: str, developer: str, publisher: str,
    dates: dict[str, str | None], used: set[str], extra: dict[str, Any],
) -> dict[str, Any] | None:
    title = clean_text(title_cell)
    if not title:
        return None
    iso = sorted(d for d in dates.values() if d and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d))
    years = sorted({int(d[:4]) for d in dates.values() if d and re.match(r"\d{4}", d)})
    slug = _slug(covers.normalize_title(title) or title).lower() or "game"
    ext = f"wikipedia:{cfg['id']}:{slug}"
    n = 2
    while ext in used:
        ext = f"wikipedia:{cfg['id']}:{slug}-{n}"
        n += 1
    used.add(ext)
    target, display = first_link(title_cell)
    custom = {
        "platform": cfg["platform"],
        "release_dates": {k: v for k, v in dates.items() if v} or None,
        "release_year": years[0] if years else None,
        "source": "Wikipedia",
        **extra,
    }
    return {
        "external_id": ext,
        "title": title[:500],
        "region": _regions(dates),
        "developer": developer[:200] or None,
        "publisher": publisher[:200] or None,
        "release_date": iso[0] if iso else None,
        "release_year": years[0] if years else None,
        "related_items_group": str(uuid.uuid5(_GROUP_NS, f"{cfg['id']}:{covers.normalize_title(title)}")),
        "cover_image_url": None,
        "images": [],
        "custom_fields": {k: v for k, v in custom.items() if v not in (None, [], {}, "")},
        "_image_title": target if link_ok_for_image(target, display or title) else None,
    }


def date_value(text: str) -> str | None:
    """ISO date when complete, else the year as text, else None."""
    iso, year = parse_date(text)
    return iso or (str(year) if year else None)


def _released(date_text: str, today: _dt.date) -> tuple[str | None, bool]:
    """``(normalized, released)``; ``released`` False for TBA or future dates."""
    iso, year = parse_date(date_text)
    if iso:
        return iso, iso <= today.isoformat()
    if year:
        return str(year), year <= today.year
    return None, False


def rows_wiiu(wikitext: str, cfg: dict[str, Any], today: _dt.date, report: list[str]) -> list[dict]:
    used: set[str] = set()
    items = []
    for cells in _data_rows(find_table(wikitext)):
        if len(cells) < 7:
            continue
        if "dagger" not in cells[0].lower() and "†" not in cells[0]:
            continue  # not released physically
        dates = {k: date_value(clean_text(c)) for k, c in zip(("JP", "NA", "AU", "EU"), cells[3:7], strict=True)}
        item = _item(cfg, cells[0], clean_text(cells[1]), clean_text(cells[2]), dates, used, {})
        if item:
            items.append(item)
    report.append(f"wiiu: {len(items)} physical rows (dagger)")
    return items


def rows_switch(wikitext: str, cfg: dict[str, Any], today: _dt.date, report: list[str]) -> list[dict]:
    used: set[str] = set()
    items = []
    skipped = 0
    for cells in _data_rows(find_table(wikitext)):
        if len(cells) < 5:
            continue
        flags = cells[4]
        if re.search(r"&nbsp;D&nbsp;|>\s*D\s*<", flags):
            skipped += 1
            continue  # digital-only badge
        date, released = _released(clean_text(cells[3]), today)
        if not released:
            report.append(f"skip (unreleased): {clean_text(cells[0])}")
            continue
        item = _item(cfg, cells[0], clean_text(cells[1]), clean_text(cells[2]), {"ANY": date}, used, {})
        if item:
            items.append(item)
    report.append(f"{cfg['id']}: skipped {skipped} digital-only rows")
    return items


def rows_switch2(wikitext: str, cfg: dict[str, Any], today: _dt.date, report: list[str]) -> list[dict]:
    """Switch 2 list: no physical/digital or Game-Key Card column exists."""
    used: set[str] = set()
    items = []
    for cells in _data_rows(find_table(wikitext)):
        if len(cells) < 4:
            continue
        date, released = _released(clean_text(cells[3]), today)
        if not released:
            report.append(f"skip (unreleased): {clean_text(cells[0])}")
            continue
        item = _item(cfg, cells[0], clean_text(cells[1]), clean_text(cells[2]), {"ANY": date}, used, {})
        if item:
            items.append(item)
    return items


def rows_neogeo(wikitext: str, cfg: dict[str, Any], today: _dt.date, report: list[str]) -> list[dict]:
    used: set[str] = set()
    items = []
    for cells in _data_rows(find_table(wikitext)):
        if len(cells) < 6:
            continue
        mvs, aes = (clean_text(c) for c in cells[3:5])
        dates = {"MVS": date_value(mvs), "AES": date_value(aes)}
        if not any(dates.values()):
            continue  # CD-only release (covered by the neogeocd catalog)
        extra = {"mvs_release": dates["MVS"], "aes_release": dates["AES"]}
        item = _item(cfg, cells[0], clean_text(cells[1]), clean_text(cells[2]), dates, used, extra)
        if item:
            items.append(item)
    return items


ROW_PARSERS = {"wiiu": rows_wiiu, "switch": rows_switch, "switch2": rows_switch2, "neogeo": rows_neogeo}


def build_items(
    cfg: dict[str, Any], cache_dir: Path, *, use_network: bool, report: list[str],
    today: _dt.date | None = None,
) -> list[dict]:
    today = today or _dt.datetime.now(_dt.UTC).date()
    items: list[dict] = []
    for page in PAGES[cfg["id"]]:
        text = fetch_wikitext(page, cache_dir, use_network=use_network)
        rows = ROW_PARSERS[cfg["id"]](text, cfg, today, report)
        for row in rows:
            row["sources"] = [sources.src(f"Wikipedia: {page}", sources.wiki_url(page), "data")]
        items.extend(rows)
    titles = sorted({i["_image_title"] for i in items if i.get("_image_title")})
    images = fetch_page_images(titles, cache_dir, use_network=use_network) if titles else {}
    for item in items:
        article = item.pop("_image_title", None)
        url = images.get(article or "")
        if url:
            item["images"] = [{"url": url, "type": image_type(url), "source": "wikipedia"}]
            item["cover_image_url"] = url
            item["custom_fields"]["image_match"] = "wikipedia"
            item["sources"].append(sources.src(f"Wikipedia: {article}", sources.wiki_url(article), "image"))
        link = pricecharting.link(cfg["id"], item.get("region"), item["title"])
        if link:
            item["external_links"] = [link]
        sources.add_image_pages(item)
    items.sort(key=lambda i: (i["title"].lower(), i["external_id"]))
    return items
