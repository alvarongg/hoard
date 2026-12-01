"""Platform definitions for the game catalogs (format v2, see CATALOG_FORMAT_V2.md).

One entry per catalog id. To add a platform, add an entry to ``PLATFORMS``:

- ``source``: ``nointro`` | ``redump`` | ``wikipedia``.
- ``parts``: one per DAT / thumbnail repo (sub-platforms such as Game Boy Color).
  ``id`` is used in ``external_id`` (``nointro:<id>:<crc>``), ``label`` goes to
  ``custom_fields.platform``.
- ``media``/``template``: physical media and component template key.
"""

from __future__ import annotations

from typing import Any


def _c(key: str, es: str, en: str, role: str, default: bool) -> dict[str, Any]:
    return {"key": key, "name_es": es, "name_en": en, "role": role, "default": default}


COMPONENT_TEMPLATES: dict[str, list[dict[str, Any]]] = {
    "cartridge": [
        _c("cartridge", "Cartucho", "Cartridge", "primary", True),
        _c("box", "Caja", "Box", "packaging", True),
        _c("manual", "Manual", "Manual", "documentation", True),
        _c("tray", "Bandeja / protector interno", "Tray / inner protector", "packaging", False),
        _c("inserts", "Insertos", "Inserts", "insert", False),
        _c("spine_card", "Spine card / obi", "Spine card / obi", "insert", False),
        _c("protective_sleeve", "Funda / bolsa", "Protective sleeve / bag", "packaging", False),
        _c("registration_card", "Tarjeta de registro / garantía", "Registration card", "insert", False),
    ],
    "disc": [
        _c("disc", "Disco", "Disc", "primary", True),
        _c("case", "Estuche", "Case", "packaging", True),
        _c("manual", "Manual", "Manual", "documentation", True),
        _c("inserts", "Insertos", "Inserts", "insert", False),
        _c("spine_card", "Spine card / obi", "Spine card / obi", "insert", False),
        _c("registration_card", "Tarjeta de registro / garantía", "Registration card", "insert", False),
    ],
    "game_key_card": [
        _c("game_key_card", "Game-Key Card", "Game-Key Card", "primary", True),
        _c("case", "Estuche", "Case", "packaging", True),
        _c("inserts", "Insertos", "Inserts", "insert", False),
    ],
}

BRAND_SOURCE = {
    "nointro": ("no-intro", "No-Intro DAT (libretro-database) + libretro-thumbnails",
                "https://github.com/libretro/libretro-database"),
    "redump": ("redump", "Redump DAT (libretro-database) + libretro-thumbnails",
               "https://github.com/libretro/libretro-database"),
    "wikipedia": ("wikipedia", "Wikipedia (lists of games)", "https://en.wikipedia.org/"),
}


def _part(pid: str, label: str, dat: str, thumbs: str) -> dict[str, str]:
    return {"id": pid, "label": label, "dat": dat, "thumbs": thumbs}


def _single(
    cid: str, name: str, brand: str, platform: str, media: str, source: str,
    dat: str, thumbs: str, *, version: str = "1.1.0", description: str | None = None,
    template: str | None = None,
) -> dict[str, Any]:
    return {
        "id": cid,
        "name": name,
        "brand": brand,
        "platform": platform,
        "media": media,
        "source": source,
        "template": template or ("cartridge" if media == "cartridge" else "disc"),
        "sub_category": platform,
        "version": version,
        "description": description or f"Todas las ediciones físicas de {platform}",
        "parts": [_part(cid, platform, dat, thumbs)],
    }


def _multi(
    cid: str, name: str, brand: str, platform: str, media: str, source: str,
    parts: list[dict[str, str]], *, version: str = "1.1.0", description: str | None = None,
) -> dict[str, Any]:
    return {
        "id": cid,
        "name": name,
        "brand": brand,
        "platform": platform,
        "media": media,
        "source": source,
        "template": "cartridge" if media == "cartridge" else "disc",
        "sub_category": platform,
        "version": version,
        "description": description or f"Todas las ediciones físicas de {platform}",
        "parts": parts,
    }


_N = "Nintendo"
_S = "Sega"

PLATFORMS: dict[str, dict[str, Any]] = {p["id"]: p for p in [
    # ---- No-Intro: Nintendo ----
    _single("nes", "Nintendo NES / Famicom", _N, "NES / Famicom", "cartridge", "nointro",
            "Nintendo - Nintendo Entertainment System", "Nintendo_-_Nintendo_Entertainment_System",
            version="2.1.0"),
    _single("fds", "Nintendo Famicom Disk System", _N, "Famicom Disk System", "disc", "nointro",
            "Nintendo - Family Computer Disk System", "Nintendo_-_Family_Computer_Disk_System"),
    _multi("snes", "Nintendo SNES / Super Famicom", _N, "SNES / Super Famicom", "cartridge", "nointro", [
        _part("snes", "SNES / Super Famicom", "Nintendo - Super Nintendo Entertainment System",
              "Nintendo_-_Super_Nintendo_Entertainment_System"),
        _part("sufami", "Sufami Turbo", "Nintendo - Sufami Turbo", "Nintendo_-_Sufami_Turbo"),
    ]),
    _single("vb", "Nintendo Virtual Boy", _N, "Virtual Boy", "cartridge", "nointro",
            "Nintendo - Virtual Boy", "Nintendo_-_Virtual_Boy"),
    _single("n64", "Nintendo 64", _N, "Nintendo 64", "cartridge", "nointro",
            "Nintendo - Nintendo 64", "Nintendo_-_Nintendo_64"),
    _single("n64dd", "Nintendo 64DD", _N, "64DD", "disc", "nointro",
            "Nintendo - Nintendo 64DD", "Nintendo_-_Nintendo_64DD"),
    _multi("gameboy", "Nintendo Game Boy / Game Boy Color", _N, "Game Boy", "cartridge", "nointro", [
        _part("gb", "Game Boy", "Nintendo - Game Boy", "Nintendo_-_Game_Boy"),
        _part("gbc", "Game Boy Color", "Nintendo - Game Boy Color", "Nintendo_-_Game_Boy_Color"),
    ], version="1.2.0",
        description="Todas las ediciones de Game Boy y Game Boy Color (No-Intro)"),
    _single("gba", "Nintendo Game Boy Advance", _N, "Game Boy Advance", "cartridge", "nointro",
            "Nintendo - Game Boy Advance", "Nintendo_-_Game_Boy_Advance", version="1.2.0",
            description="Todas las ediciones de Game Boy Advance (No-Intro)"),
    # DS: the libretro "Nintendo DSi" DAT only holds DSiWare (digital), so it is excluded.
    _single("nds", "Nintendo DS", _N, "Nintendo DS", "cartridge", "nointro",
            "Nintendo - Nintendo DS", "Nintendo_-_Nintendo_DS"),
    _multi("3ds", "Nintendo 3DS / New Nintendo 3DS", _N, "Nintendo 3DS", "cartridge", "nointro", [
        _part("3ds", "Nintendo 3DS", "Nintendo - Nintendo 3DS", "Nintendo_-_Nintendo_3DS"),
        _part("n3ds", "New Nintendo 3DS", "Nintendo - New Nintendo 3DS", "Nintendo_-_Nintendo_3DS"),
    ]),
    _single("pokemini", "Nintendo Pokémon mini", _N, "Pokémon mini", "cartridge", "nointro",
            "Nintendo - Pokemon Mini", "Nintendo_-_Pokemon_Mini"),
    # ---- No-Intro: Sega ----
    _single("sg1000", "Sega SG-1000", _S, "SG-1000", "cartridge", "nointro",
            "Sega - SG-1000", "Sega_-_SG-1000"),
    _single("sms", "Sega Master System / Mark III", _S, "Master System", "cartridge", "nointro",
            "Sega - Master System - Mark III", "Sega_-_Master_System_-_Mark_III"),
    _single("gg", "Sega Game Gear", _S, "Game Gear", "cartridge", "nointro",
            "Sega - Game Gear", "Sega_-_Game_Gear"),
    _single("genesis", "Sega Mega Drive / Genesis", _S, "Mega Drive / Genesis", "cartridge", "nointro",
            "Sega - Mega Drive - Genesis", "Sega_-_Mega_Drive_-_Genesis", version="2.1.0"),
    _single("32x", "Sega 32X", _S, "32X", "cartridge", "nointro",
            "Sega - 32X", "Sega_-_32X"),
    _single("pico", "Sega Pico", _S, "Sega Pico", "cartridge", "nointro",
            "Sega - PICO", "Sega_-_PICO"),
    # ---- No-Intro: SNK ----
    _multi("ngp", "SNK Neo Geo Pocket / Color", "SNK", "Neo Geo Pocket", "cartridge", "nointro", [
        _part("ngp", "Neo Geo Pocket", "SNK - Neo Geo Pocket", "SNK_-_Neo_Geo_Pocket"),
        _part("ngpc", "Neo Geo Pocket Color", "SNK - Neo Geo Pocket Color",
              "SNK_-_Neo_Geo_Pocket_Color"),
    ]),
    # ---- Redump ----
    _single("gc", "Nintendo GameCube", _N, "GameCube", "disc", "redump",
            "Nintendo - GameCube", "Nintendo_-_GameCube"),
    _single("wii", "Nintendo Wii", _N, "Wii", "disc", "redump",
            "Nintendo - Wii", "Nintendo_-_Wii"),
    _single("segacd", "Sega Mega-CD / Sega CD", _S, "Mega-CD / Sega CD", "disc", "redump",
            "Sega - Mega-CD - Sega CD", "Sega_-_Mega-CD_-_Sega_CD"),
    _single("saturn", "Sega Saturn", _S, "Saturn", "disc", "redump",
            "Sega - Saturn", "Sega_-_Saturn"),
    _single("dreamcast", "Sega Dreamcast", _S, "Dreamcast", "disc", "redump",
            "Sega - Dreamcast", "Sega_-_Dreamcast"),
    _single("neogeocd", "SNK Neo Geo CD", "SNK", "Neo Geo CD", "disc", "redump",
            "SNK - Neo Geo CD", "SNK_-_Neo_Geo_CD"),
    _single("psx", "Sony PlayStation", "Sony", "PlayStation", "disc", "redump",
            "Sony - PlayStation", "Sony_-_PlayStation"),
    _single("ps2", "Sony PlayStation 2", "Sony", "PlayStation 2", "disc", "redump",
            "Sony - PlayStation 2", "Sony_-_PlayStation_2"),
    _single("ps3", "Sony PlayStation 3", "Sony", "PlayStation 3", "disc", "redump",
            "Sony - PlayStation 3", "Sony_-_PlayStation_3"),
    _single("psp", "Sony PlayStation Portable", "Sony", "PSP", "disc", "redump",
            "Sony - PlayStation Portable", "Sony_-_PlayStation_Portable"),
    # ---- Wikipedia (physical releases only) ----
    {
        "id": "wiiu", "name": "Nintendo Wii U", "brand": _N, "platform": "Wii U",
        "media": "disc", "source": "wikipedia", "template": "disc", "sub_category": "Wii U",
        "version": "1.1.0", "description": "Juegos físicos de Wii U (Wikipedia)",
        "wiki_page": "List of Wii U games", "parts": [],
    },
    {
        "id": "switch", "name": "Nintendo Switch", "brand": _N, "platform": "Nintendo Switch",
        "media": "card", "source": "wikipedia", "template": "cartridge",
        "sub_category": "Nintendo Switch", "version": "1.1.0",
        "description": "Juegos físicos de Nintendo Switch (Wikipedia)",
        "wiki_page": "List of Nintendo Switch games (0–9 and A)", "parts": [],
    },
    {
        "id": "switch2", "name": "Nintendo Switch 2", "brand": _N, "platform": "Nintendo Switch 2",
        "media": "mixed", "source": "wikipedia", "template": "cartridge",
        "sub_category": "Nintendo Switch 2", "version": "1.1.0",
        "description": "Juegos físicos de Nintendo Switch 2 (Wikipedia)",
        "wiki_page": "List of Nintendo Switch 2 games", "parts": [],
    },
    {
        "id": "neogeo", "name": "SNK Neo Geo AES / MVS", "brand": "SNK",
        "platform": "Neo Geo AES / MVS", "media": "cartridge", "source": "wikipedia",
        "template": "cartridge", "sub_category": "Neo Geo AES / MVS", "version": "1.1.0",
        "description": "Juegos de Neo Geo AES/MVS (Wikipedia)",
        "wiki_page": "List of Neo Geo games", "parts": [],
    },
]}

# Catalogs that cannot be built from the available sources (reported, not generated).
UNAVAILABLE: dict[str, str] = {
    "vita": (
        "libretro-database 'Sony - PlayStation Vita' (No-Intro) only holds PSN digital dumps "
        "(.pkg/.vpk): no game-card dumps, so every entry is digital and excluded."
    ),
}


def get_platform(cid: str) -> dict[str, Any]:
    return PLATFORMS[cid]


def all_ids() -> list[str]:
    return list(PLATFORMS)


def components_for(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    return [dict(c) for c in COMPONENT_TEMPLATES[cfg["template"]]]
