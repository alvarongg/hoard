"""Build catalog items from the No-Intro DATs published by libretro-database.

One item per distinct release (each region, revision and edition is its own
item), so collectors can register exactly the cartridge they own. Releases of
the same game share ``related_items_group`` (a deterministic UUID) so the app
can show them together.

Sources (offline generation, cached on disk; the app never calls them):
- ``libretro-database/metadat/no-intro/<System>.dat``: every known dump.
- ``libretro-database/metadat/<field>/<System>.dat``: developer, publisher,
  release year/month, genre, serial and franchise, keyed by ROM CRC.
- ``libretro-thumbnails/<repo>``: box art, else title screen, else screenshot.
  Thumbnail files use the No-Intro name, so most matches are exact.
"""

from __future__ import annotations

import json
import re
import urllib.request
import uuid
from collections.abc import Iterable
from pathlib import Path
from urllib.parse import quote

from scripts.gen_catalog import covers

DB_RAW = "https://raw.githubusercontent.com/libretro/libretro-database/master/metadat/{field}/{system}.dat"
META_FIELDS = ("developer", "publisher", "releaseyear", "releasemonth", "genre", "serial", "franchise")
_GROUP_NS = uuid.UUID("6f1d9a52-6a57-4f4a-9a3d-6c1e2b7f0a10")

# Dumps that are not a retail/collectible cartridge.
_EXCLUDE = re.compile(
    r"^(beta|proto|prototype|sample|demo|kiosk|debug|hack|pirate|aftermarket|homebrew|"
    r"program|test program|competition cart|virtual console|switch online|"
    r"[^)]*collection|[^)]*classic mini|[^)]*nintendo power|e-reader)\b",
    re.IGNORECASE,
)
_REGION_TAG = {
    "usa": "NA", "canada": "NA",
    "europe": "PAL", "australia": "PAL", "germany": "PAL", "france": "PAL", "spain": "PAL",
    "italy": "PAL", "uk": "PAL", "sweden": "PAL", "netherlands": "PAL", "scandinavia": "PAL",
    "japan": "JP", "asia": "ASIA", "korea": "KR", "china": "CN", "taiwan": "TW", "hong kong": "ASIA",
    "brazil": "BR", "world": "WORLD",
    "russia": "RU", "greece": "PAL", "portugal": "PAL", "poland": "PAL", "denmark": "PAL",
    "norway": "PAL", "finland": "PAL", "belgium": "PAL", "switzerland": "PAL", "austria": "PAL",
    "new zealand": "PAL", "mexico": "NA", "latin america": "NA", "india": "ASIA",
}
_LANG = re.compile(r"^[A-Z][a-z](?:-[A-Z][a-z])?(?:[,+][A-Z][a-z](?:-[A-Z][a-z])?)*$")
_REV = re.compile(r"^(rev\s*\w+|v\d[\w.]*)$", re.IGNORECASE)
_THUMB_BAD_CHARS = re.compile(r'[&*/:`<>?\\|"]')


# ----------------------------- fetching -----------------------------


def fetch_text(url: str, cache: Path, *, use_network: bool) -> str:
    if cache.is_file():
        return cache.read_text(encoding="utf-8")
    if not use_network:
        raise FileNotFoundError(f"no cache for {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "hoard-catalog-generator/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        text = resp.read().decode("utf-8", errors="replace")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(text, encoding="utf-8")
    return text


def fetch_dats(system: str, cache_dir: Path, *, use_network: bool) -> dict[str, str]:
    out = {}
    for field in ("no-intro", *META_FIELDS):
        url = DB_RAW.format(field=field, system=quote(system))
        cache = cache_dir / "libretro-database" / field / f"{system}.dat"
        try:
            out[field] = fetch_text(url, cache, use_network=use_network)
        except Exception:  # metadata files are optional
            if field == "no-intro":
                raise
            out[field] = ""
    return out


# ----------------------------- DAT parsing -----------------------------

_TOKEN = re.compile(r'"((?:[^"\\]|\\.)*)"|(\()|(\))|([^\s()"]+)')


def parse_dat(text: str) -> list[dict]:
    """Parse a clrmamepro DAT into a list of ``game`` blocks (dicts).

    Nested blocks (``rom ( ... )``) become dicts; repeated keys keep the first.
    """
    tokens = [m.group(1) if m.group(1) is not None else m.group(0) for m in _TOKEN.finditer(text)]
    pos = 0

    def block() -> dict:
        nonlocal pos
        data: dict = {}
        while pos < len(tokens):
            tok = tokens[pos]
            if tok == ")":
                pos += 1
                return data
            key = tok
            pos += 1
            if pos < len(tokens) and tokens[pos] == "(":
                pos += 1
                value: object = block()
            else:
                value = tokens[pos] if pos < len(tokens) else ""
                pos += 1
            data.setdefault(key, value)
        return data

    games: list[dict] = []
    while pos < len(tokens):
        tok = tokens[pos]
        pos += 1
        if pos < len(tokens) and tokens[pos] == "(":
            pos += 1
            body = block()
            if tok == "game":
                games.append(body)
    return games


def metadata_by_crc(dats: dict[str, str]) -> dict[str, dict[str, str]]:
    meta: dict[str, dict[str, str]] = {}
    for field in META_FIELDS:
        for game in parse_dat(dats.get(field, "")):
            rom = game.get("rom") if isinstance(game.get("rom"), dict) else {}
            crc = str(rom.get("crc", "")).upper()
            if crc and field in game:
                meta.setdefault(crc, {})[field] = str(game[field])
    return meta


# ----------------------------- naming -----------------------------


def split_name(name: str) -> tuple[str, list[str]]:
    """``Title (USA, Europe) (Rev 1) (SGB Enhanced)`` -> (``Title``, [tags])."""
    head, _, rest = name.partition(" (")
    tags = re.findall(r"\(([^)]*)\)", "(" + rest) if rest else []
    return head.strip(), [t.strip() for t in tags]


def _clean(value: str) -> str:
    """libretro metadata uses ``???`` for unknown parts."""
    return re.sub(r"\s*\?{3}\s*", " ", value).strip(" ,")


def is_collectible(tags: Iterable[str]) -> bool:
    return not any(_EXCLUDE.search(t) for t in tags)


def classify_tags(tags: list[str]) -> dict:
    regions: list[str] = []
    countries: list[str] = []
    languages: list[str] = []
    variation: list[str] = []
    unlicensed = False
    for tag in tags:
        parts = [p.strip() for p in tag.split(",")]
        mapped = [_REGION_TAG.get(p.lower()) for p in parts]
        if parts and all(mapped):
            countries.extend(parts)
            regions.extend(r for r in mapped if r and r not in regions)
        elif _LANG.match(tag):
            for code in re.split(r"[,+]", tag):
                if code not in languages:
                    languages.append(code)
        elif tag.lower() == "unl":
            unlicensed = True
        else:
            variation.append(tag)
    return {
        "regions": regions,
        "countries": countries,
        "languages": languages,
        "variation": variation,
        "unlicensed": unlicensed,
    }


def display_title(head: str) -> str:
    return covers.clean_title(head)


def group_id(system_id: str, head: str) -> str:
    return str(uuid.uuid5(_GROUP_NS, f"{system_id}:{covers.normalize_title(head)}"))


def thumb_name(no_intro_name: str) -> str:
    """libretro-thumbnails replaces filesystem-unsafe characters with ``_``."""
    return _THUMB_BAD_CHARS.sub("_", no_intro_name) + ".png"


# ----------------------------- images -----------------------------


def image_for(
    name: str, head: str, region: str | None, repo: str,
    files: dict[str, set[str]], indexes: dict[str, dict],
) -> tuple[str | None, str | None]:
    """Return ``(url, match)``: exact file for this release, else same game."""
    wanted = thumb_name(name)
    for kind in covers.KINDS:
        if wanted in files.get(kind, set()):
            return covers.RAW.format(repo=repo, kind=kind, name=quote(wanted)), "exact"
    picked_region = {"NA": "NA", "PAL": "PAL", "JP": "JP", "BR": "BR"}.get(region or "")
    for kind in covers.KINDS:
        other = covers.pick(indexes[kind], head, picked_region)
        if other:
            return covers.RAW.format(repo=repo, kind=kind, name=quote(other)), "same_game"
    return None, None


# ----------------------------- items -----------------------------


def build_items(
    *,
    system_id: str,
    platform_label: str,
    dat_system: str,
    thumbs_repo: str,
    cache_dir: Path,
    use_network: bool,
    report: list[str],
) -> list[dict]:
    dats = fetch_dats(dat_system, cache_dir, use_network=use_network)
    meta = metadata_by_crc(dats)
    names = covers.fetch_names(thumbs_repo, cache_dir, use_network=use_network)
    files = {kind: set(names.get(kind, [])) for kind in covers.KINDS}
    indexes = {kind: covers.build_index(names.get(kind, [])) for kind in covers.KINDS}

    items: list[dict] = []
    for game in parse_dat(dats["no-intro"]):
        name = str(game.get("name", "")).strip()
        if not name:
            continue
        rom = game.get("rom") if isinstance(game.get("rom"), dict) else {}
        head, tags = split_name(name)
        # Some flags (Aftermarket, Homebrew, Pirate, Unl) appear only on the ROM file name.
        _rom_head, rom_tags = split_name(str(rom.get("name", "")).rsplit(".", 1)[0])
        if not is_collectible([*tags, *rom_tags]):
            report.append(f"skip (not a retail release): {name}")
            continue
        info = classify_tags(tags)
        info["unlicensed"] = info["unlicensed"] or any(t.lower() == "unl" for t in rom_tags)
        region = "/".join(info["regions"]) or None  # e.g. "NA/PAL" for (USA, Europe)
        crc = str(rom.get("crc", "")).upper()
        m = {k: v for k, v in meta.get(crc, {}).items() if _clean(v)}
        m = {k: _clean(v) for k, v in m.items()}
        url, match = image_for(name, head, region, thumbs_repo, files, indexes)
        if not url:
            report.append(f"no image: {name}")
        custom = {
            "platform": platform_label,
            "no_intro_name": name,
            "regions": info["regions"],
            "countries": info["countries"],
            "crc32": crc or None,
            "serial": m.get("serial"),
            "genre": m.get("genre"),
            "franchise": m.get("franchise"),
            "release_year": int(m["releaseyear"]) if m.get("releaseyear", "").isdigit() else None,
            "release_month": int(m["releasemonth"]) if m.get("releasemonth", "").isdigit() else None,
            "unlicensed": info["unlicensed"],
            "image_match": match,
            "source": "No-Intro via libretro-database",
        }
        variation = ", ".join(info["variation"]) or None
        items.append(
            {
                "external_id": f"nointro:{system_id}:{crc or covers.normalize_title(name)}",
                "title": display_title(head),
                "region": region,
                "language": ",".join(info["languages"]) or None,
                "developer": m.get("developer"),
                "publisher": m.get("publisher"),
                "variation": variation,
                "related_items_group": group_id(system_id, head),
                "cover_image_url": url,
                "custom_fields": {k: v for k, v in custom.items() if v not in (None, [], "")},
            }
        )
    return items


def summarize(items: list[dict]) -> dict:
    return {
        "items": len(items),
        "with_image": sum(1 for i in items if i.get("cover_image_url")),
        "exact_image": sum(1 for i in items if i["custom_fields"].get("image_match") == "exact"),
        "groups": len({i["related_items_group"] for i in items}),
    }


if __name__ == "__main__":  # quick manual check
    print(json.dumps(classify_tags(["USA, Europe", "En,Fr,De", "Rev 1", "SGB Enhanced"]), indent=1))
