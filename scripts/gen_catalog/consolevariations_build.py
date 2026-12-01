"""Build step: consolevariations.com cache -> ``hw-*`` / ``acc-*`` catalogs (no network).

consolevariations.com is the primary source. Curated / Wikipedia rows are matched to
its items by model number, colour / edition and region; matched rows enrich the CV item
(model number, colour, ...), unmatched rows are kept (``unverified`` when no Wikipedia
article confirms them) and ambiguous ones carry ``possible_duplicate_of``.
"""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

from scripts.gen_catalog import hardware as hw

ATTRIBUTION = "Datos e imágenes: consolevariations.com (con permiso)"
CV_VERSION = "1.1.0"

# consolevariations platform slug (/database/<slug>) -> (catalog id, sub-platform label)
PLATFORM_MAP: dict[str, tuple[str, str]] = {
    "famicom": ("nes", "Famicom"), "nes": ("nes", "NES"),
    "famicom-disk-system": ("nes", "Famicom Disk System"),
    "snes": ("snes", "SNES / Super Famicom"),
    "virtual-boy": ("vb", "Virtual Boy"),
    "nintendo-64": ("n64", "Nintendo 64"), "nintendo-64-dd": ("n64", "64DD"),
    "gamecube": ("gc", "GameCube"),
    "nintendo-wii": ("wii", "Wii"), "nintendo-wii-u": ("wiiu", "Wii U"),
    "nintendo-switch": ("switch", "Nintendo Switch"), "nintendo-switch-lite": ("switch", "Nintendo Switch Lite"),
    "nintendo-switch-oled-model": ("switch", "Nintendo Switch OLED Model"),
    "nintendo-switch-2": ("switch2", "Nintendo Switch 2"),
    "game-boy": ("gameboy", "Game Boy"), "game-boy-pocket": ("gameboy", "Game Boy Pocket"),
    "game-boy-light": ("gameboy", "Game Boy Light"), "game-boy-color": ("gameboy", "Game Boy Color"),
    "game-boy-advance": ("gba", "Game Boy Advance"), "game-boy-advance-sp": ("gba", "Game Boy Advance SP"),
    "game-boy-micro": ("gba", "Game Boy Micro"),
    "nintendo-ds": ("nds", "Nintendo DS"), "nintendo-ds-lite": ("nds", "Nintendo DS Lite"),
    "nintendo-dsi": ("nds", "Nintendo DSi"), "nintendo-dsi-xl": ("nds", "Nintendo DSi XL"),
    "nintendo-3ds": ("3ds", "Nintendo 3DS"), "nintendo-3ds-xl": ("3ds", "Nintendo 3DS XL"),
    "nintendo-2ds": ("3ds", "Nintendo 2DS"), "new-nintendo-3ds": ("3ds", "New Nintendo 3DS"),
    "new-nintendo-3ds-xl": ("3ds", "New Nintendo 3DS XL"), "new-nintendo-2ds-xl": ("3ds", "New Nintendo 2DS XL"),
    "pokemon-mini": ("pokemini", "Pokémon mini"),
    "sega-sg-x000": ("sg1000", "SG-1000 / Mark III"), "sega-master-system": ("sms", "Master System"),
    "sega-game-gear": ("gg", "Game Gear"),
    "sega-genesis-mega-drive": ("genesis", "Mega Drive / Genesis"), "sega-mega-cd": ("genesis", "Mega-CD / Sega CD"),
    "sega-32x": ("genesis", "32X"),
    "sega-saturn": ("saturn", "Saturn"), "sega-dreamcast": ("dreamcast", "Dreamcast"), "sega-pico": ("pico", "Pico"),
    "neo-geo-aes": ("neogeo", "Neo Geo AES"), "neo-geo-cd": ("neogeo", "Neo Geo CD"),
    "neo-geo-pocket": ("ngp", "Neo Geo Pocket"), "neo-geo-pocket-color": ("ngp", "Neo Geo Pocket Color"),
    "sony-playstation": ("psx", "PlayStation"),
    "sony-playstation-2": ("ps2", "PlayStation 2"), "sony-playstation-2-slim": ("ps2", "PlayStation 2 Slim"),
    "sony-psx": ("ps2", "PSX (DESR)"),
    "sony-playstation-3": ("ps3", "PlayStation 3"), "sony-playstation-3-slim": ("ps3", "PlayStation 3 Slim"),
    "sony-playstation-3-super-slim": ("ps3", "PlayStation 3 Super Slim"),
    "sony-psp-x000-series": ("psp", "PSP"), "sony-psp-go": ("psp", "PSP Go"),
    "sony-playstation-vita": ("vita", "PlayStation Vita"), "sony-playstation-tv": ("vita", "PlayStation TV"),
}
HW_TYPES = {"consoles"}
ACC_TYPES = {"accessories", "controllers", "faceplate"}
SKIP_TYPES = {"devkits", "kiosks", "prototypes"}  # not retail products; counted in the report
KEEP_BRANDS = {"Nintendo", "Sega", "Sony", "SNK", "Neo Geo"}

COUNTRY_REGION = {
    "japan": "JP", "united states": "NA", "usa": "NA", "canada": "NA", "mexico": "NA",
    "brazil": "BR", "south korea": "KR", "korea": "KR", "china": "CN", "taiwan": "TW", "hong kong": "ASIA",
    "singapore": "ASIA", "asia": "ASIA", "russia": "RU", "worldwide": "WORLD", "world": "WORLD",
    "europe": "PAL", "united kingdom": "PAL", "uk": "PAL", "france": "PAL", "germany": "PAL", "spain": "PAL",
    "italy": "PAL", "australia": "PAL", "new zealand": "PAL", "netherlands": "PAL", "portugal": "PAL",
    "sweden": "PAL", "ireland": "PAL", "belgium": "PAL", "austria": "PAL", "switzerland": "PAL",
    "denmark": "PAL", "norway": "PAL", "finland": "PAL", "poland": "PAL", "south africa": "PAL",
}
REGION_ORDER = ["JP", "NA", "PAL", "BR", "KR", "CN", "TW", "ASIA", "RU", "WORLD"]
SLUG_REGION = {"jp": "JP", "na": "NA", "us": "NA", "eu": "PAL", "pal": "PAL", "uk": "PAL", "au": "PAL",
               "kr": "KR", "br": "BR", "cn": "CN", "tw": "TW", "asia": "ASIA"}
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def regions_of(item: dict) -> list[str]:
    found = {COUNTRY_REGION[d["country"].lower()] for d in item.get("release_dates", [])
             if d.get("country", "").lower() in COUNTRY_REGION}
    if not found:
        m = re.search(r"\[([A-Za-z]{2,4})\]\s*$", item.get("name") or "")
        suffix = (m.group(1) if m else item["slug"].rsplit("-", 1)[-1]).lower()
        if suffix in SLUG_REGION:
            found = {SLUG_REGION[suffix]}
    return [r for r in REGION_ORDER if r in found]


def parse_date(text: str) -> tuple[int | None, str | None]:
    """(year, ISO date only when the full date is known)."""
    t = (text or "").strip()
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", t)
    if m:
        return int(m.group(1)), t
    m = re.fullmatch(r"([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})", t)
    if m and m.group(1).lower() in _MONTHS:
        return int(m.group(3)), f"{int(m.group(3)):04d}-{_MONTHS[m.group(1).lower()]:02d}-{int(m.group(2)):02d}"
    m = re.fullmatch(r"(\d{1,2}) ([A-Za-z]{3})[a-z]*\.? (\d{4})", t)
    if m and m.group(2).lower() in _MONTHS:
        return int(m.group(3)), f"{int(m.group(3)):04d}-{_MONTHS[m.group(2).lower()]:02d}-{int(m.group(1)):02d}"
    m = re.search(r"\b(19[6-9]\d|20[0-3]\d)\b", t)
    return (int(m.group(1)), None) if m else (None, None)


def variation_of(item: dict) -> str | None:
    """Colour / edition text: the item name without brand, platform, 'Console' and region tag."""
    name = re.sub(r"\[[^\]]*\]", " ", item.get("name") or "")
    drop = (item.get("brand") or "", item.get("platform") or "")
    for d in drop:
        name = re.sub(re.escape(d), " ", name, flags=re.IGNORECASE) if d else name
    name = re.sub(r"\b(console|handheld)\b", " ", name, flags=re.IGNORECASE)
    name = re.sub(r"\s+", " ", name).strip(" -")
    return name[:200] or None


def cv_item(it: dict, pid: str, label: str, kind: str, cfg: dict) -> dict:
    regions = regions_of(it)
    years, full = [], []
    for d in it.get("release_dates", []):
        y, iso = parse_date(d.get("date", ""))
        if y:
            years.append(y)
        if iso:
            full.append(iso)
    y0 = min(years) if years else None
    iso0 = min(full) if full and min(full)[:4] == str(y0) else None
    facts = it.get("facts", {})
    le = facts.get("Limited Edition") or it.get("properties", {}).get("Limited Edition")
    tier, score = it.get("rarity_tier"), it.get("rarity_score")
    details = f"Rareza: {tier} — {score}/100. " if tier and score is not None else ""
    details += (it.get("description") or "")
    if it.get("more_info"):
        details += " " + " ".join(it["more_info"])
    produced = facts.get("Amount Produced Exact") or ""
    n_img = len(it.get("images", []))
    images = [{"url": u, "type": "console" if (kind == "console" and i == 0) else "photo",
               "source": "consolevariations.com"} for i, u in enumerate(it.get("images", []))]
    cf = {
        "platform": label, "cv_slug": it["slug"], "cv_item_type": it.get("item_type"),
        "source": "consolevariations.com", "source_url": it["url"], "attribution": ATTRIBUTION,
        "regions": regions, "rarity_score": score, "rarity_tier": tier,
        "release_type": facts.get("Release Type"), "region_code": facts.get("Region Code"),
        "limited_edition": le, "release_dates": {d["country"]: d["date"] for d in it.get("release_dates", [])},
        "release_year": y0, "manufacturer": it.get("brand"), "cv_facts": facts, "color": facts.get("Color"),
    }
    row = {
        "title": (it.get("name") or it["slug"])[:500], "subtitle": None,
        "region": "/".join(regions)[:50] or None,
        "manufacturer": it.get("brand") or cfg["brand"], "brand": cfg["brand"],
        "variation": variation_of(it), "variation_details": details.strip()[:1500] or None,
        "release_year": y0, "release_date": iso0, "rarity": tier,
        "production_run": int(produced) if produced.isdigit() else None,
        "is_limited_edition": bool(le and le.strip().lower() not in ("no", "none", "-", "")),
        "is_promotional": (facts.get("Release Type") or "").lower() in ("promotional", "promo"),
        "images": images, "cover_image_url": images[0]["url"] if n_img else None,
        "_group": label, "_external_id": f"cv:{it['slug']}",
        "custom_fields": {k: v for k, v in cf.items() if v not in (None, "", [], {})},
    }
    return row


# ------------------------------------------------------------------------ merge

_STOP = {"edition", "limited", "set", "bundle", "console", "the", "with", "and", "new", "nintendo", "sega",
         "sony", "model", "special", "version"}


def _tokens(s: str | None, min_len: int = 3) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", hw._norm_words(s)) if len(t) >= min_len and t not in _STOP}


def match_score(row: dict, cv: dict) -> int:
    """How well a curated / Wikipedia row matches a CV item (0 = no match)."""
    cf = row["custom_fields"]
    text = f"{cv['title']} {cv.get('variation_details') or ''}"
    ntext = hw._norm(text)
    ttoks = _tokens(text, 2)
    code, color = cf.get("model_number"), cf.get("color")
    edition = " ".join(x for x in (cf.get("edition"), cf.get("bundle")) if x)
    score = 0
    code_hit = bool(code) and hw._norm(code) in ntext
    if code_hit:
        score += 4
    col_hit = bool(color) and _tokens(color) <= ttoks and bool(_tokens(color))
    if col_hit:
        score += 2
    ed_toks = _tokens(edition)
    ed_hit = bool(ed_toks) and len(ed_toks & ttoks) >= max(1, (len(ed_toks) + 1) // 2)
    if ed_hit:
        score += 2
    model_toks = _tokens(row.get("_group"))
    model_hit = bool(model_toks) and model_toks <= ttoks
    if model_hit:
        score += 1
    r1 = set((row.get("region") or "").split("/")) - {""}
    r2 = set((cv.get("region") or "").split("/")) - {""}
    if r1 and r2 and "WORLD" not in r1 | r2:
        if r1 & r2:
            score += 1
        else:
            return 0
    if not (code_hit or (col_hit and model_hit) or (ed_hit and model_hit)):
        return 0
    return score if score >= 4 else 0


def merge_cv(cv_items: list[dict], others: list[dict]) -> tuple[list[dict], dict]:
    """Merge curated + Wikipedia rows (``others``) into CV items. Returns (items, counters)."""
    stats = {"merged": 0, "kept_curated": 0, "kept_wikipedia": 0, "unverified": 0, "possible_duplicates": 0}
    out = list(cv_items)
    claimed: dict[str, int] = {}
    for row in others:
        scored = sorted(((match_score(row, c), i) for i, c in enumerate(cv_items)), reverse=True)
        best = scored[0] if scored else (0, -1)
        tie = len(scored) > 1 and scored[1][0] == best[0] and best[0] > 0
        cf = row["custom_fields"]
        if best[0] > 0 and not tie and best[1] not in claimed:
            target = cv_items[best[1]]
            claimed[best[1]] = 1
            tcf = target["custom_fields"]
            for k in ("model_number", "color", "edition", "bundle"):
                if cf.get(k) and not tcf.get(k):
                    tcf[k] = cf[k]
            tcf["curated_match"] = cf.get("source")
            if cf.get("wikipedia_verified") or cf.get("source") == "wikipedia":
                tcf["wikipedia_verified"] = True
                if cf.get("wikipedia_article"):
                    tcf["wikipedia_article"] = cf["wikipedia_article"]
            if not target.get("region") and row.get("region"):
                target["region"] = row["region"]
            if not target.get("images") and row.get("images"):
                target["images"], target["cover_image_url"] = row["images"], row.get("cover_image_url")
            stats["merged"] += 1
            continue
        kept = dict(row)
        kcf = dict(cf)
        if best[0] > 0:  # tie or already merged: keep both and point at the closest CV item
            kcf["possible_duplicate_of"] = cv_items[best[1]]["_external_id"]
            stats["possible_duplicates"] += 1
        if cf.get("source") == "wikipedia":
            stats["kept_wikipedia"] += 1
        else:
            stats["kept_curated"] += 1
            if not cf.get("wikipedia_verified"):
                kcf["unverified"] = True
                stats["unverified"] += 1
        kept["custom_fields"] = kcf
        out.append(kept)
    return out, stats


# ------------------------------------------------------------------------- build


def load_cache(cache: Path) -> tuple[list[dict], dict]:
    items, skipped = [], {"unmapped_platform": {}, "type_skipped": {}, "other_brand": 0, "no_type": 0}
    for p in sorted((cache / "items").glob("*.json")):
        it = json.loads(p.read_text(encoding="utf-8"))
        brand = it.get("catalog_brand") or it.get("brand")
        if brand not in KEEP_BRANDS:
            skipped["other_brand"] += 1
            continue
        if it.get("platform_slug") not in PLATFORM_MAP:
            k = it.get("platform_slug") or it.get("platform") or "?"
            skipped["unmapped_platform"][k] = skipped["unmapped_platform"].get(k, 0) + 1
            continue
        t = it.get("item_type")
        if t in SKIP_TYPES:
            skipped["type_skipped"][t] = skipped["type_skipped"].get(t, 0) + 1
            continue
        if t not in HW_TYPES | ACC_TYPES:
            skipped["no_type"] += 1
            continue
        items.append(it)
    return items, skipped


def build_all(cache: Path, system: str = "all", *, images: bool = True) -> dict:
    from scripts.gen_catalog import build as b

    raw, skipped = load_cache(cache)
    wanted = None if system == "all" else {system.removeprefix("hw-").removeprefix("acc-")}
    by: dict[tuple[str, str], list[dict]] = {}
    for it in raw:
        pid, label = PLATFORM_MAP[it["platform_slug"]]
        kind = "console" if it["item_type"] in HW_TYPES else "accessory"
        by.setdefault((pid, kind), []).append((it, label))
    report = {}
    for pid in hw.PLATFORMS:
        if wanted and pid not in wanted:
            continue
        cfg = hw.PLATFORMS[pid]
        base_items, st = hw.collect_items(pid, images=images)
        cvs = [cv_item(it, pid, label, "console", cfg) for it, label in by.get((pid, "console"), [])]
        if cvs:
            items, mstats = merge_cv(cvs, base_items)
        else:  # nothing cached for this platform yet: keep the curated + Wikipedia items as they are
            for o in base_items:
                if not o["custom_fields"].get("wikipedia_verified") and o["custom_fields"].get("source") == "curated":
                    o["custom_fields"]["unverified"] = True
            items = base_items
            mstats = {"merged": 0, "kept_curated": st["curated"], "kept_wikipedia": st["wikipedia"],
                      "unverified": sum(1 for o in items if o["custom_fields"].get("unverified")),
                      "possible_duplicates": 0}
        doc = hw.finalize(pid, cfg, items, cv=bool(cvs), version=CV_VERSION if cvs else None)
        report[f"hw-{pid}"] = _write(b, doc, {"cv": len(cvs), **mstats, "total": len(doc["items"]),
                                              "with_image": sum(1 for i in doc["items"] if i["images"])})
        accs = [cv_item(it, pid, label, "accessory", cfg) for it, label in by.get((pid, "accessory"), [])]
        if accs:
            doc = hw.finalize(pid, cfg, accs, kind="accessory", cv=True, version=CV_VERSION)
            report[f"acc-{pid}"] = _write(b, doc, {"cv": len(accs), "total": len(doc["items"]),
                                                   "with_image": sum(1 for i in doc["items"] if i["images"])})
    report["_skipped"] = skipped
    print(json.dumps(report, ensure_ascii=False, indent=1))
    (cache / "last-build.json").write_text(json.dumps(
        {"at": dt.datetime.now(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "report": report}, ensure_ascii=False,
        indent=1), encoding="utf-8")
    return report


def _write(b, doc: dict, stats: dict) -> dict:
    cat = doc["catalog"]
    content = b._dump(doc)
    fname = f"{cat['id']}.v1.json"
    (b.CATALOGS_DIR / fname).write_text(content, encoding="utf-8")
    b._update_manifest(cat["id"], {"name": cat["name"], "description": cat["description"],
                                   "version": cat["version"], "file": fname}, len(doc["items"]), content)
    return stats
