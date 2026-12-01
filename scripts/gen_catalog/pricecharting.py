"""PriceCharting candidate links (CATALOG_FORMAT_V2_1.md, "External links").

Emits an unverified candidate URL ``https://www.pricecharting.com/game/<console>/<title>``
for game, console and accessory items whose platform has a known slug. The browser
extension verifies it later (``verified`` is always false here).
"""

from __future__ import annotations

import re
import unicodedata

BASE = "https://www.pricecharting.com/game/"

# Part / catalog id -> NA console slug (see the slug list in CATALOG_FORMAT_V2_1.md).
# Platforms that are not listed (Sufami Turbo, 64DD, Pokemon mini, SG-1000, Pico,
# Neo Geo Pocket mono) get no link.
CONSOLE_SLUG: dict[str, str] = {
    "nes": "nes", "fds": "famicom-disk-system", "snes": "super-nintendo", "vb": "virtual-boy",
    "n64": "nintendo-64", "gc": "gamecube", "wii": "wii", "wiiu": "wii-u",
    "switch": "nintendo-switch", "switch2": "nintendo-switch-2",
    "gb": "gameboy", "gbc": "gameboy-color", "gba": "gameboy-advance",
    "nds": "nintendo-ds", "3ds": "nintendo-3ds", "n3ds": "nintendo-3ds",
    "sms": "sega-master-system", "gg": "sega-game-gear", "genesis": "sega-genesis",
    "segacd": "sega-cd", "32x": "sega-32x", "saturn": "sega-saturn", "dreamcast": "sega-dreamcast",
    "neogeo": "neo-geo-aes", "neogeocd": "neo-geo-cd", "ngpc": "neo-geo-pocket-color",
    "psx": "playstation", "ps2": "playstation-2", "ps3": "playstation-3", "psp": "psp",
    "vita": "playstation-vita",
}
# Documented Japan exceptions (everything else is ``jp-<slug>``).
JP_SLUG = {"nes": "famicom", "snes": "super-famicom"}
# Region preference when an item spans several regions: NA first, then PAL, then Japan.
_REGION_ORDER = ("NA", "PAL", "JP")


def slugify_title(title: str) -> str:
    """Lowercase, ``&`` -> ``and``, apostrophes/periods/colons removed, other runs -> ``-``.

    Accents are folded first (``Pokémon`` -> ``pokemon``).
    """
    t = unicodedata.normalize("NFKD", title)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    t = t.replace("&", " and ")
    t = re.sub(r"['\u2019\u2018.:]", "", t)
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def pick_region(region: str | None) -> str | None:
    """``"NA"``, ``"PAL"`` or ``"JP"`` (None = unknown/world: NA slug), ``"-"`` = no link."""
    if not region:
        return "NA"
    found = {r.strip() for r in region.split("/")}
    for r in _REGION_ORDER:
        if r in found:
            return r
    return "NA" if "WORLD" in found else "-"


def console_slug(part: str | None, region: str | None) -> str | None:
    base = CONSOLE_SLUG.get(part or "")
    if not base:
        return None
    picked = pick_region(region)
    if picked == "-":
        return None
    if picked == "PAL":
        return f"pal-{base}"
    if picked == "JP":
        return f"jp-{JP_SLUG.get(part or '', base)}"
    return base


def link(part: str | None, region: str | None, title: str) -> dict | None:
    slug = console_slug(part, region)
    tslug = slugify_title(title)
    if not slug or not tslug:
        return None
    return {"site": "pricecharting", "url": f"{BASE}{slug}/{tslug}", "verified": False}


_HW_LABELS = [  # (catalog id, label regex) -> part id; first match wins
    ("gameboy", r"color", "gbc"), ("gameboy", r"", "gb"),
    ("nes", r"disk", "fds"), ("nes", r"", "nes"),
    ("genesis", r"mega-?cd|sega cd", "segacd"), ("genesis", r"32x", "32x"),
    ("genesis", r"", "genesis"),
    ("neogeo", r"\bcd\b", "neogeocd"), ("neogeo", r"", "neogeo"),
    ("ngp", r"color", "ngpc"), ("ngp", r"", "ngp"),
]


def hardware_part(pid: str, label: str | None) -> str | None:
    """Part id for a hw/acc item of catalog ``pid`` (``hw-<pid>`` without the prefix)."""
    for cid, pattern, part in _HW_LABELS:
        if cid == pid and re.search(pattern, label or "", re.IGNORECASE):
            return part
    return pid


def hardware_link(pid: str, label: str | None, region: str | None, title: str) -> dict | None:
    """Hardware titles end with an appended ``(REGION)`` tag of ours: drop it before slugging."""
    clean = re.sub(r"\s*\((?:[A-Z]{2,5}(?:/[A-Z]{2,5})*)\)\s*$", "", title)
    return link(hardware_part(pid, label), region, clean)
