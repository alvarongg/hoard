"""Hardware catalogs (``hw-<platform>``): every console / handheld model and variant.

Sources, in order of precedence per item:

1. ``scripts/gen_catalog/hardware/<id>.json``: curated, hand-checked retail
   products (``source: curated``, every row carries a ``ref``).
2. Wikipedia (automated): tables, bullet lists in model/colour/edition sections
   and model-code mentions of the console articles listed in ``PLATFORMS``.
3. Wikimedia Commons: images (free licences only, author + licence kept).

A future importer from an authorised consolevariations.com export can feed
``merge_items`` with rows of the same shape: items are merged by
``model_number`` + ``region`` + ``color`` (see ``item_key``).

Run standalone::

    python3 -m scripts.gen_catalog.hardware --system all|hw-<id> [--no-images] [--offline]
"""

from __future__ import annotations

import argparse
import html
import json
import re
import unicodedata
import uuid
from pathlib import Path

CURATED_DIR = Path(__file__).resolve().parent / "hardware"
CATALOG_VERSION = "1.2.0"
# The importer on main only accepts "1.0" (v2 is a strict superset and unknown keys are
# ignored). Switch to "2.0" once CatalogImportService.SUPPORTED_VERSIONS includes it.
SCHEMA_VERSION = "2.0"
_DENY_IMG = re.compile(r"shirt|logo|controller|gamepad|cartridge|\bdisc\b|screenshot|cover|box ?art|"
                       r"manual|memory ?card|adapter|stick|mouse|cable|remote|battery|motherboard|board|pcb|"
                       r"\bchip|mod\b|poster|\bads?\b|advert|museum|exhibit|display|stand\b|"
                       r"dock\b|charger|keyboard|\bpack\b|collection|cake|\btoy|figure|plush|\bhand\b|holding|"
                       r"playing|girl|\bkid|people|expo|show|booth|wallpaper|icon|diagram|schematic|palette|\btest|sensor|zapper|"
                       r"label|基盤|circuit|inside|internals|teardown|opened|dissassembled|disassembled", re.IGNORECASE)
UA_NOTE = "hoard-catalog-generator/1.0"
_NS = uuid.UUID("5b0c1f60-8a54-4d3e-9a52-7a4f4c0d6b11")

CONSOLE_COMPONENTS = [
    {"key": "console", "name_es": "Consola", "name_en": "Console", "role": "primary", "default": True},
    {"key": "box", "name_es": "Caja", "name_en": "Box", "role": "packaging", "default": True},
    {"key": "manual", "name_es": "Manual", "name_en": "Manual", "role": "documentation", "default": True},
    {"key": "inserts", "name_es": "Insertos", "name_en": "Inserts", "role": "insert", "default": False},
    {"key": "tray", "name_es": "Bandeja / protector interno", "name_en": "Tray", "role": "packaging", "default": True},
    {"key": "bags", "name_es": "Bolsas", "name_en": "Bags", "role": "packaging", "default": False},
    {"key": "warranty_card", "name_es": "Garantía", "name_en": "Warranty card", "role": "documentation", "default": False},
    {"key": "power_supply", "name_es": "Fuente de alimentación", "name_en": "Power supply", "role": "accessory", "default": True},
    {"key": "av_cable", "name_es": "Cable AV", "name_en": "AV cable", "role": "accessory", "default": True},
    {"key": "controllers", "name_es": "Controles", "name_en": "Controllers", "role": "accessory", "default": True},
    {"key": "accessories", "name_es": "Accesorios", "name_en": "Accessories", "role": "accessory", "default": False},
]

ACCESSORY_COMPONENTS = [
    {"key": "accessory", "name_es": "Accesorio", "name_en": "Accessory", "role": "primary", "default": True},
    {"key": "box", "name_es": "Caja", "name_en": "Box", "role": "packaging", "default": True},
    {"key": "manual", "name_es": "Manual", "name_en": "Manual", "role": "documentation", "default": True},
    {"key": "inserts", "name_es": "Insertos", "name_en": "Inserts", "role": "insert", "default": False},
]

# id -> config. ``articles``: English Wikipedia titles scanned for tables, lists
# and model codes. ``code_re``: model-number pattern of the platform.
PLATFORMS: dict[str, dict] = {
    "nes": {"name": "Nintendo Entertainment System / Famicom", "sub": "NES", "brand": "Nintendo",
            "articles": ["Nintendo Entertainment System models", "Nintendo Entertainment System",
                         "Family Computer Disk System", "NES Classic Edition"],
            "code_re": r"(?:HVC|NES|CLV|FDS)-\d{3}"},
    "snes": {"name": "Super Nintendo / Super Famicom", "sub": "SNES", "brand": "Nintendo",
             "articles": ["Super Nintendo Entertainment System", "Satellaview", "Sufami Turbo",
                          "Super NES Classic Edition"],
             "code_re": r"(?:SHVC|SNSP|SNS|CLV)-\d{3}"},
    "vb": {"name": "Nintendo Virtual Boy", "sub": "Virtual Boy", "brand": "Nintendo",
           "articles": ["Virtual Boy"], "code_re": r"VUE-\d{3}"},
    "n64": {"name": "Nintendo 64 / 64DD", "sub": "Nintendo 64", "brand": "Nintendo",
            "articles": ["Nintendo 64", "64DD"], "code_re": r"(?:NUS|NUD)-\d{3}"},
    "gc": {"name": "Nintendo GameCube", "sub": "GameCube", "brand": "Nintendo",
           "articles": ["GameCube"], "code_re": r"DOL-\d{3}"},
    "wii": {"name": "Nintendo Wii", "sub": "Wii", "brand": "Nintendo",
            "articles": ["Wii", "Wii Mini"], "code_re": r"RVL-\d{3}"},
    "wiiu": {"name": "Nintendo Wii U", "sub": "Wii U", "brand": "Nintendo",
             "articles": ["Wii U"], "code_re": r"WUP-\d{3}"},
    "switch": {"name": "Nintendo Switch", "sub": "Nintendo Switch", "brand": "Nintendo",
               "articles": ["Nintendo Switch", "Nintendo Switch Lite", "Nintendo Switch (OLED model)"],
               "code_re": r"(?:HAC|HDH|HEG)-\d{3}"},
    "switch2": {"name": "Nintendo Switch 2", "sub": "Nintendo Switch 2", "brand": "Nintendo",
                "articles": ["Nintendo Switch 2"], "code_re": r"BEE-\d{3}"},
    "gameboy": {"name": "Nintendo Game Boy / Game Boy Color", "sub": "Game Boy", "brand": "Nintendo",
                "articles": ["Game Boy", "Game Boy Color"], "code_re": r"(?:DMG|MGB|MGL|CGB)-\d{3}"},
    "gba": {"name": "Nintendo Game Boy Advance", "sub": "Game Boy Advance", "brand": "Nintendo",
            "articles": ["Game Boy Advance", "Game Boy Advance SP", "Game Boy Micro"],
            "code_re": r"(?:AGB|AGS|OXY)-\d{3}"},
    "nds": {"name": "Nintendo DS", "sub": "Nintendo DS", "brand": "Nintendo",
            "articles": ["Nintendo DS", "Nintendo DS Lite", "Nintendo DSi"],
            "code_re": r"(?:NTR|USG|TWL)-\d{3}"},
    "3ds": {"name": "Nintendo 3DS", "sub": "Nintendo 3DS", "brand": "Nintendo",
            "articles": ["Nintendo 3DS", "Nintendo 2DS", "New Nintendo 3DS", "New Nintendo 2DS XL"],
            "code_re": r"(?:CTR|SPR|KTR|JAN|RED|FTR)-\d{3}"},
    "pokemini": {"name": "Pokémon mini", "sub": "Pokémon mini", "brand": "Nintendo",
                 "articles": ["Pokémon Mini"], "code_re": r"MIN-\d{3}"},
    "sg1000": {"name": "Sega SG-1000", "sub": "SG-1000", "brand": "Sega",
               "articles": ["SG-1000"], "code_re": r"(?:SG|SC)-\d{4}"},
    "sms": {"name": "Sega Master System", "sub": "Master System", "brand": "Sega",
            "articles": ["Master System"], "code_re": r"MK-\d{4}"},
    "gg": {"name": "Sega Game Gear", "sub": "Game Gear", "brand": "Sega",
           "articles": ["Game Gear"], "code_re": r"HGG-\d{4}"},
    "genesis": {"name": "Sega Mega Drive / Genesis (+ Mega-CD, 32X)", "sub": "Genesis", "brand": "Sega",
                "articles": ["Sega Genesis", "Sega CD", "32X", "Sega Nomad"],
                "code_re": r"(?:MK|HAA)-\d{4}"},
    "saturn": {"name": "Sega Saturn", "sub": "Saturn", "brand": "Sega",
               "articles": ["Sega Saturn"], "code_re": r"(?:HST|MK)-\d{4,5}"},
    "dreamcast": {"name": "Sega Dreamcast", "sub": "Dreamcast", "brand": "Sega",
                  "articles": ["Dreamcast"], "code_re": r"HKT-\d{4}"},
    "pico": {"name": "Sega Pico", "sub": "Sega Pico", "brand": "Sega",
             "articles": ["Sega Pico"], "code_re": r"HPC-\d{4}"},
    "neogeo": {"name": "SNK Neo Geo AES / MVS / CD", "sub": "Neo Geo", "brand": "SNK",
               "articles": ["Neo Geo", "Neo Geo CD"], "code_re": r"NEO-(?:AES|CD)\w*"},
    "ngp": {"name": "SNK Neo Geo Pocket / Color", "sub": "Neo Geo Pocket", "brand": "SNK",
            "articles": ["Neo Geo Pocket"], "code_re": r"NPG-\d{3}"},
    "psx": {"name": "Sony PlayStation", "sub": "PlayStation", "brand": "Sony",
            "articles": ["PlayStation models", "PlayStation (console)"],
            "code_re": r"SCPH-\d{4}", "sony_region": True},
    "ps2": {"name": "Sony PlayStation 2", "sub": "PlayStation 2", "brand": "Sony",
            "articles": ["PlayStation 2 models", "PlayStation 2"],
            "code_re": r"SCPH-\d{5}", "sony_region": True},
    "ps3": {"name": "Sony PlayStation 3", "sub": "PlayStation 3", "brand": "Sony",
            "articles": ["PlayStation 3 models", "Timeline of PlayStation 3 SKUs"],
            "code_re": r"CECH-[0-9][0-9A-Z]{3}[A-Z]?"},
    "psp": {"name": "Sony PSP", "sub": "PSP", "brand": "Sony",
            "articles": ["PlayStation Portable"], "code_re": r"PSP-[N]?\d{4}", "sony_region": True},
    "vita": {"name": "Sony PlayStation Vita", "sub": "PS Vita", "brand": "Sony",
             "articles": ["PlayStation Vita", "PlayStation TV"],
             "code_re": r"(?:PCH|VTE)-\d{4}", "sony_region": True},
}

SECTION_RE = re.compile(r"colou?r|special|limited|edition|variation|variant|model|revision|bundle|sku|"
                        r"hardware", re.IGNORECASE)
SONY_REGION = {"0": "JP", "1": "NA", "2": "PAL", "3": "ASIA", "4": "PAL"}


# --------------------------------------------------------------------------- text


def clean_wikitext(s: str) -> str:
    """Strip refs, templates, links and markup to plain text."""
    s = re.sub(r"<ref[^>/]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.DOTALL)
    s = re.sub(r"<!--.*?-->", "", s, flags=re.DOTALL)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.IGNORECASE)
    s = re.sub(r"<[^>]+>", "", s)
    for _ in range(4):
        s = re.sub(r"\{\{[^{}]*\}\}", lambda m: _template_text(m.group(0)), s)
    s = re.sub(r"\[\[(?:File|Image):[^\]]*\]\]", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\[https?://\S+\s+([^\]]*)\]", r"\1", s)
    s = re.sub(r"'{2,}", "", s)
    s = html.unescape(s).replace("\xa0", " ")
    return re.sub(r"[ \t]+", " ", s).strip()


def _template_text(t: str) -> str:
    inner = t[2:-2]
    name, _, rest = inner.partition("|")
    low = name.strip().lower()
    if low in ("nowrap", "small", "abbr", "lang", "nihongo", "transliteration", "unbulleted list"):
        parts = [p for p in rest.split("|") if "=" not in p]
        return parts[0] if parts else ""
    if low.startswith(("dts", "sort", "date", "start date")):
        nums = re.findall(r"\d+", rest)
        return "-".join(nums[:3])
    return ""


def split_sections(wt: str) -> list[tuple[str, str]]:
    """[(heading, body)] for every ==...== section; leading text has heading ''."""
    parts = re.split(r"^(={2,5})\s*(.*?)\s*\1\s*$", wt, flags=re.MULTILINE)
    out = [("", parts[0])]
    for i in range(1, len(parts), 3):
        out.append((clean_wikitext(parts[i + 1]), parts[i + 2]))
    return out


def parse_tables(body: str) -> list[dict]:
    """Wikitext tables -> [{"headers": [...], "rows": [[cell,...],...]}]."""
    tables = []
    for m in re.finditer(r"\{\|(.*?)\n\|\}", body, flags=re.DOTALL):
        headers: list[str] = []
        rows: list[list[str]] = []
        cur: list[str] | None = None
        for raw in m.group(1).split("\n"):
            line = raw.strip()
            if line.startswith("|-"):
                if cur:
                    rows.append(cur)
                cur = []
            elif line.startswith("!"):
                cells = re.split(r"!!|\n!", line[1:])
                hs = [clean_wikitext(_cell_value(c)) for c in cells]
                if cur is None or not rows and not cur:
                    headers.extend(hs)
                elif cur is not None:
                    cur.extend(hs)
            elif line.startswith("|") and not line.startswith(("|+", "|}")):
                if cur is None:
                    cur = []
                for c in line[1:].split("||"):
                    cur.append(clean_wikitext(_cell_value(c)))
        if cur:
            rows.append(cur)
        tables.append({"headers": headers, "rows": rows})
    return tables


def _cell_value(c: str) -> str:
    # drop "attr=.. |" prefix (but not wiki links "[[a|b]]")
    if "|" in c and "[[" not in c.split("|", 1)[0] and "{{" not in c.split("|", 1)[0]:
        return c.split("|", 1)[1]
    return c


def parse_bullets(body: str) -> list[str]:
    out = []
    for line in body.split("\n"):
        if line.startswith("*") and not line.startswith("**"):
            t = clean_wikitext(line.lstrip("* "))
            if t:
                out.append(t)
    return out


def _norm(s: str | None) -> str:
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def _norm_words(s: str | None) -> str:
    """Lowercase ASCII with every non-alphanumeric run turned into one space."""
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def code_region(code: str | None, cfg: dict) -> str | None:
    if code and cfg.get("sony_region"):
        m = re.search(r"(\d)$", code)
        if m:
            return SONY_REGION.get(m.group(1))
    return None


def _year(s: str) -> int | None:
    m = re.search(r"\b(19[6-9]\d|20[0-3]\d)\b", s)
    return int(m.group(1)) if m else None


# ------------------------------------------------------------------- Wikipedia


def wiki_records(platform: str, cfg: dict, articles: dict[str, str]) -> list[dict]:
    """Extract records from raw wikitext ({title: wikitext}); pure, no network."""
    code_re = re.compile(r"\b(" + cfg["code_re"] + r")\b")
    recs: list[dict] = []
    for title, wt in articles.items():
        url = "https://en.wikipedia.org/wiki/" + title.replace(" ", "_")
        for heading, body in split_sections(wt):
            if re.search(r"reference|external|see also|bibliograph|notes|games", heading, re.IGNORECASE):
                continue
            # 1) tables
            for tb in parse_tables(body):
                recs.extend(_table_records(tb, platform, cfg, code_re, title, heading, url))
            # 2) bullets in model/colour/edition sections
            if SECTION_RE.search(heading):
                for b in parse_bullets(body):
                    codes = code_re.findall(b)
                    if codes and len(b) <= 160:
                        recs.append({"kind": "bullet", "text": b, "code": codes[0] if codes else None,
                                     "year": _year(b), "article": title, "section": heading, "url": url})
            # 3) code mentions with a sentence of context
            text = clean_wikitext(re.sub(r"\{\|.*?\n\|\}", "", body, flags=re.DOTALL))
            for sent in re.split(r"(?<=[.!?])\s+|\n+", text):
                for code in dict.fromkeys(code_re.findall(sent)):
                    recs.append({"kind": "mention", "text": sent[:300], "code": code,
                                 "year": _year(sent), "article": title, "section": heading, "url": url})
    return recs


def _col(headers: list[str], pat: str) -> int | None:
    for i, h in enumerate(headers):
        if re.search(pat, h, re.IGNORECASE):
            return i
    return None


def _table_records(tb, platform, cfg, code_re, title, heading, url) -> list[dict]:
    h = tb["headers"]
    im = _col(h, r"model|code|part|sku|number")
    if im is None:
        return []
    ir = _col(h, r"region|country|market")
    ic = _col(h, r"colou?r")
    iy = _col(h, r"release|date|year|launch|introduc")
    inm = _col(h, r"name|edition|title|variant|version|bundle")
    out = []
    for row in tb["rows"]:
        if im >= len(row):
            continue
        codes = code_re.findall(row[im])
        if not codes:
            continue
        def get(i: int | None, row: list[str] = row) -> str | None:
            return row[i] if i is not None and i < len(row) and row[i] else None

        for code in dict.fromkeys(codes):
            out.append({"kind": "table", "code": code, "region_text": get(ir), "color": get(ic),
                        "year": _year(get(iy) or ""), "name": get(inm),
                        "text": " | ".join(c for c in row if c)[:300],
                        "article": title, "section": heading, "url": url})
    return out


def fetch_articles(cfg: dict, offline: bool = False) -> dict[str, str]:
    from scripts.gen_catalog import wiki

    out = {}
    for t in cfg["articles"]:
        wt = wiki.wikitext(t)
        if wt:
            out[t] = wt
    return out


# ----------------------------------------------------------------------- items


def load_curated(pid: str) -> dict:
    p = CURATED_DIR / f"{pid}.json"
    if not p.is_file():
        return {"rows": []}
    return json.loads(p.read_text(encoding="utf-8"))


def item_key(it: dict) -> tuple[str, str, str]:
    """Merge key: model_number + region + color (all normalised)."""
    cf = it.get("custom_fields", {})
    return (_norm(cf.get("model_number")), _norm(it.get("region")), _norm(cf.get("color")))


def curated_items(pid: str, cfg: dict, data: dict) -> list[dict]:
    items = []
    for r in data.get("rows", []):
        model = r["model"]
        code, region, color = r.get("c"), r.get("r"), r.get("col")
        edition, bundle = r.get("ed"), r.get("b")
        title = " ".join(x for x in (model, code, color, edition) if x)
        if bundle:
            title += f" [{bundle}]"
        if region:
            title += f" ({region})"
        year = r.get("y")
        it = {
            "title": title[:500],
            "subtitle": r.get("sub"),
            "region": region[:50] if region else None,
            "manufacturer": r.get("mf") or data.get("manufacturer") or cfg["brand"],
            "brand": cfg["brand"],
            "variation": " ".join(x for x in (color, edition) if x)[:200] or None,
            "variation_details": r.get("note"),
            "release_year": year,
            "release_date": r.get("d"),
            "_group": model,
            "custom_fields": _cf(r, cfg, "curated", r.get("ref") or data.get("ref"), model),
        }
        items.append(it)
    return items


def _cf(r: dict, cfg: dict, source: str, source_url: str | None, model: str) -> dict:
    cf = {
        "platform": r.get("plat") or model,
        "model_number": r.get("c"),
        "color": r.get("col"),
        "edition": r.get("ed"),
        "bundle": r.get("b"),
        "regions": [x for x in re.split(r"/", r["r"])] if r.get("r") else [],
        "manufacturer": r.get("mf") or cfg["brand"],
        "release_year": r.get("y"),
        "source": source,
        "source_url": source_url,
    }
    return {k: v for k, v in cf.items() if v not in (None, [], "")}


def wiki_items(pid: str, cfg: dict, recs: list[dict]) -> list[dict]:
    """One item per distinct model code found in Wikipedia (tables win over bullets/mentions)."""
    best: dict[tuple[str, str], dict] = {}
    rank = {"table": 0, "bullet": 1, "mention": 2}
    for r in recs:
        if not r.get("code"):
            continue
        region = code_region(r["code"], cfg)
        k = (r["code"], region or "")
        if k not in best or rank[r["kind"]] < rank[best[k]["kind"]]:
            best[k] = r
    items = []
    for (code, region), r in sorted(best.items()):
        base = cfg["sub"] if cfg["sub"] else pid
        row = {"c": code, "r": region or None, "col": r.get("color"), "y": r.get("year")}
        title = f"{base} {code}" + (f" ({region})" if region else "")
        items.append({
            "title": title[:500], "subtitle": None, "region": region or None,
            "manufacturer": cfg["brand"], "brand": cfg["brand"],
            "variation": (r.get("color") or None), "variation_details": r["text"][:300],
            "release_year": r.get("year"), "release_date": None, "_group": base,
            "custom_fields": _cf(row, cfg, "wikipedia", r["url"], base)
            | {"wikipedia_article": r["article"], "wikipedia_section": r["section"]},
        })
    return items


def merge_items(curated: list[dict], other: list[dict]) -> tuple[list[dict], int]:
    """Merge by (model_number, region, color). Curated wins; ``other`` rows whose
    model number is already covered by any curated item are dropped (the curated
    row is the more specific one) and mark it ``wikipedia_verified`` instead."""
    out = list(curated)
    seen = {item_key(i) for i in out}
    codes = {_norm(i["custom_fields"].get("model_number")): i for i in out
             if i["custom_fields"].get("model_number")}
    verified = 0
    for o in other:
        code = _norm(o["custom_fields"].get("model_number"))
        if code and code in codes and o["custom_fields"].get("source") in (None, "wikipedia"):
            for i in out:
                if _norm(i["custom_fields"].get("model_number")) == code and \
                        "wikipedia_verified" not in i["custom_fields"]:
                    i["custom_fields"]["wikipedia_verified"] = True
                    i["custom_fields"]["wikipedia_article"] = o["custom_fields"].get("wikipedia_article")
                    verified += 1
            continue
        k = item_key(o)
        if k in seen:
            continue
        seen.add(k)
        out.append(o)
    return out, verified


# ---------------------------------------------------------------------- images

_FREE = re.compile(r"cc|public domain|pd|gfdl|free", re.IGNORECASE)


def _phrase_re(text: str, sep: str) -> re.Pattern:
    toks = [re.escape(t) for t in re.findall(r"[A-Za-z0-9]+", text)]
    return re.compile(r"(?<![A-Za-z0-9])" + sep.join(toks) + r"(?![A-Za-z0-9])", re.IGNORECASE)


def _all_names() -> set[str]:
    names = {c["sub"] for c in PLATFORMS.values()}
    for pid in PLATFORMS:
        names |= {r["model"] for r in load_curated(pid).get("rows", [])}
    return names


def title_matches(title: str, *, code: str | None, name: str | None, color: str | None,
                  rivals: set[str] = frozenset()) -> bool:
    """Strict check that a Commons file title is a photo of this model (pure, testable)."""
    t = title.removeprefix("File:")
    if not re.search(r"\.(jpe?g|png|webp)$", t, re.IGNORECASE) or _DENY_IMG.search(t):
        return False
    if code:
        if not _phrase_re(code, "[-_ ]?").search(t):
            return False
        # a bare code is ambiguous ("RED-001", "SF1"): the title must also name the product
        toks = [w for w in re.findall(r"[A-Za-z0-9]+", name or "") if len(w) >= 3 and w.lower() != "new"]
        if toks and not any(re.search(r"(?<![A-Za-z0-9])" + re.escape(w) + r"(?![A-Za-z0-9])", t, re.IGNORECASE)
                            for w in toks):
            return False
        if any(_phrase_re(r, r"[\W_]*").search(t) for r in rivals):
            return False
    elif name:
        if not _phrase_re(name, r"[\W_]*").search(t):
            return False
        if any(_phrase_re(r, r"[\W_]*").search(t) for r in rivals):
            return False
    return not (color and not _phrase_re(color, r"[\W_]*").search(t))


def _commons_titles(query: str, **match) -> list[str]:
    from scripts.gen_catalog import wiki

    d = wiki.api("commons.wikimedia.org", {"action": "query", "list": "search", "srnamespace": "6",
                                           "srsearch": query, "srlimit": "20"})
    return [x["title"] for x in d.get("query", {}).get("search", [])
            if title_matches(x["title"], **match)]


def attach_images(pid: str, items: list[dict], offline: bool = False) -> int:
    """Commons only, free licences only. A file is attached to an item when its title
    contains the model number, or the model name (and, if the item has a colour, the colour)."""
    from scripts.gen_catalog import wiki

    names = _all_names()
    found: dict[tuple, list[str]] = {}
    for it in items:
        cf = it["custom_fields"]
        code, color, group = cf.get("model_number"), cf.get("color"), it["_group"]
        keys = []
        if code:
            keys.append(("code", code, group))
        keys.append(("name", group, color))
        for k in keys:
            if k in found:
                continue
            if k[0] == "code":
                rivals = {n for n in names if n != group and group.lower() in n.lower()}
                found[k] = _commons_titles(k[1], code=k[1], name=group, color=None, rivals=rivals)
            else:
                rivals = {n for n in names if n != k[1] and k[1].lower() in n.lower()}
                q = f"{k[1]} {k[2]}" if k[2] else k[1]
                found[k] = _commons_titles(q, code=None, name=k[1], color=k[2], rivals=rivals)
    alltitles = sorted({t for ts in found.values() for t in ts[:5]})
    infos: dict[str, dict] = {}
    for i in range(0, len(alltitles), 40):
        d = wiki.api("commons.wikimedia.org", {
            "action": "query", "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": "800",
            "titles": "|".join(alltitles[i:i + 40])})
        for p in d.get("query", {}).get("pages", []):
            ii = (p.get("imageinfo") or [None])[0]
            if ii:
                infos[p["title"]] = ii
    n = 0
    for it in items:
        cf = it["custom_fields"]
        code, color, group = cf.get("model_number"), cf.get("color"), it["_group"]
        cands = []
        if code:
            cands += [t for t in found.get(("code", code, group), [])
                      if not color or _norm(color) in _norm(t)]
        cands += found.get(("name", group, color), [])
        imgs = []
        for t in dict.fromkeys(cands):
            ii = infos.get(t)
            if not ii:
                continue
            em = ii.get("extmetadata", {})
            lic = (em.get("LicenseShortName") or {}).get("value", "")
            author = clean_wikitext((em.get("Artist") or {}).get("value", "")) or "unknown"
            if not _FREE.search(lic):
                continue
            imgs.append({"url": ii.get("thumburl") or ii["url"], "type": "console",
                         "source": f"Wikimedia Commons: {t} ({lic}, {author})"[:300]})
            if len(imgs) == 2:
                break
        if imgs:
            it["images"] = imgs
            it["cover_image_url"] = imgs[0]["url"]
            n += 1
    return n


# ---------------------------------------------------------------------- output


def finalize(pid: str, cfg: dict, items: list[dict], *, kind: str = "console", cv: bool = False,
             version: str | None = None) -> dict:
    """Build the catalog envelope. ``kind`` console -> ``hw-<id>``, accessory -> ``acc-<id>``."""
    prefix = "hw" if kind == "console" else "acc"
    out_items, used = [], set()
    for it in sorted(items, key=lambda i: (i["_group"], i["title"])):
        group = it.pop("_group")
        cf = it["custom_fields"]
        parts = (_norm(group), _norm(cf.get("model_number")), _norm(it.get("region")),
                 _norm(cf.get("color")), _norm(cf.get("edition")), _norm(cf.get("bundle")))
        base = it.get("_external_id") or f"{prefix}:{pid}:" + "-".join(x for x in parts if x)
        ext, n = base, 1
        while ext in used:
            n += 1
            ext = f"{base}-{n}"
        used.add(ext)
        row = {
            "external_id": ext,
            "title": it["title"], "subtitle": it.get("subtitle"), "region": it.get("region"),
            "language": None, "developer": None, "publisher": None,
            "manufacturer": it["manufacturer"], "brand": it["brand"],
            "release_date": it.get("release_date"), "release_year": it.get("release_year"),
            "variation": it.get("variation"), "variation_details": it.get("variation_details"),
            "related_items_group": str(uuid.uuid5(_NS, f"{prefix}:{pid}:{group}")),
            "cover_image_url": it.get("cover_image_url"),
            "images": it.get("images", []),
            "custom_fields": cf,
        }
        for k in ("rarity", "production_run", "is_prototype", "is_limited_edition", "is_promotional"):
            if it.get(k) not in (None, False):
                row[k] = it[k]
        out_items.append(row)
    hw = kind == "console"
    catalog = {
        "id": f"{prefix}-{pid}", "system": f"{prefix}-{pid}",
        "name": f"{cfg['name']} ({'hardware' if hw else 'accesorios'})",
        "version": version or CATALOG_VERSION,
        "description": (f"Consolas y variantes de {cfg['name']}: modelos, regiones, colores y ediciones especiales"
                        if hw else f"Mandos y accesorios de {cfg['name']}: variantes, regiones y ediciones"),
        "kind": kind, "brand": cfg["brand"], "platform": cfg["name"], "media": None,
        "components": CONSOLE_COMPONENTS if hw else ACCESSORY_COMPONENTS,
        "source_type": "consolevariations+wikipedia+curated" if cv else "wikipedia+curated",
        "source_name": ("consolevariations.com (autorizado) + Wikipedia (en) + curated; images: "
                        "consolevariations.com / Wikimedia Commons") if cv
        else "Wikipedia (en) + curated hardware data; images from Wikimedia Commons",
        "source_url": "https://consolevariations.com/" if cv else "https://en.wikipedia.org/",
        "target_sub_category": {"category": "Videojuegos", "sub_category": cfg["sub"]},
    }
    if cv:
        catalog["attribution"] = "Datos e imágenes: consolevariations.com (con permiso). Cada ítem enlaza a su ficha."
    from scripts.gen_catalog import hwsources

    return hwsources.enrich_doc(
        {"schema_version": SCHEMA_VERSION, "entity_type": "catalog", "catalog": catalog, "items": out_items})


def collect_items(pid: str, *, images: bool = True, offline: bool = False) -> tuple[list[dict], dict]:
    """Curated + Wikipedia items (pre-finalize) and stats for one platform."""
    cfg = PLATFORMS[pid]
    cur = curated_items(pid, cfg, load_curated(pid))
    arts = fetch_articles(cfg, offline)
    wi = wiki_items(pid, cfg, wiki_records(pid, cfg, arts))
    items, verified = merge_items(cur, wi)
    n_img = attach_images(pid, items, offline) if images else 0
    stats = {"curated": len(cur), "wikipedia": len(items) - len(cur), "verified": verified,
             "with_image": n_img, "articles": sorted(arts)}
    return items, stats


def build_platform(pid: str, *, images: bool = True, offline: bool = False) -> tuple[dict, dict]:
    items, stats = collect_items(pid, images=images, offline=offline)
    doc = finalize(pid, PLATFORMS[pid], items)
    return doc, {"items": len(doc["items"]), **stats}


def main() -> None:
    from scripts.gen_catalog import build as b

    ap = argparse.ArgumentParser(description="Generate hw-* hardware catalogs.")
    ap.add_argument("--system", required=True, help="all | hw-<id> | <id>")
    ap.add_argument("--no-images", action="store_true")
    ap.add_argument("--offline", action="store_true")
    a = ap.parse_args()
    ids = list(PLATFORMS) if a.system == "all" else [a.system.removeprefix("hw-")]
    for pid in ids:
        doc, st = build_platform(pid, images=not a.no_images, offline=a.offline)
        content = b._dump(doc)
        fname = f"hw-{pid}.v1.json"
        (b.CATALOGS_DIR / fname).write_text(content, encoding="utf-8")
        cfg = {"id": f"hw-{pid}", "name": doc["catalog"]["name"],
               "description": doc["catalog"]["description"],
               "version": doc["catalog"]["version"], "file": fname}
        b._update_manifest(cfg, len(doc["items"]), content)
        print(json.dumps({"id": f"hw-{pid}", **st}, ensure_ascii=False))


if __name__ == "__main__":
    main()
