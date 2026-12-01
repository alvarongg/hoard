"""Reference data: canonical category tree, aliases and standard components.

Single source of truth shared by ``seed.py``, the startup bootstrap and the
``tools.unify_categories`` data tool. Platform names follow the catalog format
v2 platform table (CATALOG_FORMAT_V2.md).
"""

from __future__ import annotations

import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.category import MainCategory, SubCategory
from api.models.standard_component import StandardComponent

#: Canonical sub-category (platform) names under "Videojuegos", in table order.
PLATFORMS: tuple[str, ...] = (
    "NES / Famicom",
    "Famicom Disk System",
    "SNES / Super Famicom",
    "Virtual Boy",
    "Nintendo 64",
    "64DD",
    "GameCube",
    "Wii",
    "Wii U",
    "Nintendo Switch",
    "Nintendo Switch 2",
    "Game Boy",
    "Game Boy Advance",
    "Nintendo DS",
    "Nintendo 3DS",
    "Pokémon mini",
    "SG-1000",
    "Master System",
    "Game Gear",
    "Mega Drive / Genesis",
    "Mega-CD / Sega CD",
    "32X",
    "Saturn",
    "Dreamcast",
    "Sega Pico",
    "Neo Geo AES / MVS",
    "Neo Geo CD",
    "Neo Geo Pocket / Color",
    "PlayStation",
    "PlayStation 2",
    "PlayStation 3",
    "PSP",
    "PS Vita",
)

#: Main categories that must exist, with the sub-categories created for them.
MAIN_CATEGORIES: dict[str, dict] = {
    "Videojuegos": {
        "slug": "videojuegos",
        "description": "Consolas, juegos y accesorios de videojuegos",
        "icon": "🎮",
        "subs": list(PLATFORMS),
    },
    "Música": {
        "slug": "musica",
        "description": "Vinilos, CDs, cassettes y más",
        "icon": "🎵",
        "subs": ["Vinilos", "CDs"],
    },
    "Libros": {
        "slug": "libros",
        "description": "Libros, cómics, manga y revistas",
        "icon": "📚",
        "subs": [],
    },
}

_MAIN_ALIASES = {
    "videojuegos": "Videojuegos", "videogames": "Videojuegos", "videogame": "Videojuegos",
    "videojuego": "Videojuegos", "juegos": "Videojuegos", "games": "Videojuegos",
    "musica": "Música", "music": "Música",
    "libros": "Libros", "books": "Libros",
}

_EXTRA_PLATFORM_ALIASES = {
    "NES / Famicom": ["nes", "famicom", "nintendo entertainment system", "family computer"],
    "Famicom Disk System": ["fds", "famicom disk"],
    "SNES / Super Famicom": [
        "snes", "super famicom", "super nintendo", "super nes",
        "super nintendo entertainment system",
    ],
    "Nintendo 64": ["n64"],
    "64DD": ["nintendo 64dd", "n64dd"],
    "GameCube": ["gc", "ngc", "nintendo gamecube", "game cube"],
    "Wii U": ["nintendo wii u"],
    "Wii": ["nintendo wii"],
    "Nintendo Switch": ["switch"],
    "Nintendo Switch 2": ["switch 2", "switch2"],
    "Game Boy": ["gb", "gameboy", "game boy color", "gbc", "gameboy color", "game boy / color"],
    "Game Boy Advance": ["gba", "gameboy advance"],
    "Nintendo DS": ["nds", "ds", "nintendo dsi", "dsi"],
    "Nintendo 3DS": ["3ds", "new nintendo 3ds"],
    "Pokémon mini": ["pokemon mini"],
    "SG-1000": ["sg1000", "sega sg-1000"],
    "Master System": ["sms", "sega master system"],
    "Game Gear": ["gg", "sega game gear"],
    "Mega Drive / Genesis": [
        "genesis", "sega genesis", "mega drive", "megadrive", "sega mega drive",
        "mega drive genesis", "genesis / mega drive",
    ],
    "Mega-CD / Sega CD": ["sega cd", "mega cd", "megacd", "segacd"],
    "32X": ["sega 32x"],
    "Saturn": ["sega saturn"],
    "Dreamcast": ["sega dreamcast"],
    "Sega Pico": ["pico"],
    "Neo Geo AES / MVS": ["neo geo", "neogeo", "neo geo aes", "neo geo mvs"],
    "Neo Geo CD": ["neogeo cd"],
    "Neo Geo Pocket / Color": ["ngp", "ngpc", "neo geo pocket", "neo geo pocket color"],
    "PlayStation": ["psx", "ps1", "playstation 1", "sony playstation"],
    "PlayStation 2": ["ps2", "sony playstation 2"],
    "PlayStation 3": ["ps3", "sony playstation 3"],
    "PSP": ["playstation portable", "sony psp"],
    "PS Vita": ["vita", "psvita", "playstation vita", "ps vita"],
}


def slugify(value: str) -> str:
    """Lower-case ASCII slug (accents folded)."""
    folded = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", folded.lower()).strip("-") or "item"


def normalize(value: str) -> str:
    """Comparison key: accent-folded, lower-case, alphanumerics only."""
    folded = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "", folded.lower())


def _build_platform_aliases() -> dict[str, str]:
    table: dict[str, str] = {}
    for name in PLATFORMS:
        table[normalize(name)] = name
    for canonical, aliases in _EXTRA_PLATFORM_ALIASES.items():
        for alias in aliases:
            table.setdefault(normalize(alias), canonical)
    return table


PLATFORM_ALIASES = _build_platform_aliases()


def canonical_platform(name: str) -> str:
    """Canonical platform name for ``name`` (unchanged when unknown)."""
    return PLATFORM_ALIASES.get(normalize(name), name)


def canonical_main(name: str) -> str:
    """Canonical main-category name for ``name`` (unchanged when unknown)."""
    return _MAIN_ALIASES.get(normalize(name), name)


async def ensure_reference_data(session: AsyncSession) -> dict[str, int]:
    """Idempotently create Música/Libros/Videojuegos and standard components.

    * missing main categories are created (Videojuegos only gets its
      platform sub-categories on a fresh install via ``seed.py``/importer);
    * Música always gets Vinilos and CDs;
    * sub-categories listed in ``SEEDED_SUB_CATEGORIES`` that have no standard
      components yet receive the format-doc template (never overwritten).
    """
    # Imported lazily: ``api.services`` imports this module (slugify) at load time.
    from api.services.component_templates import SEEDED_SUB_CATEGORIES, named_template

    created = {"main": 0, "sub": 0, "components": 0}
    mains = {m.name: m for m in (await session.execute(select(MainCategory))).scalars()}
    for order, (name, meta) in enumerate(MAIN_CATEGORIES.items()):
        main = mains.get(name)
        if main is None:
            main = MainCategory(
                name=name, slug=meta["slug"], description=meta["description"],
                icon=meta["icon"], sort_order=order,
            )
            session.add(main)
            await session.flush()
            mains[name] = main
            created["main"] += 1
        if name == "Música":
            have = {
                s.name for s in (
                    await session.execute(
                        select(SubCategory).where(SubCategory.main_category_id == main.id)
                    )
                ).scalars()
            }
            for sub_order, sub_name in enumerate(meta["subs"]):
                if sub_name not in have:
                    session.add(
                        SubCategory(
                            main_category_id=main.id, name=sub_name,
                            slug=slugify(sub_name), sort_order=sub_order,
                        )
                    )
                    created["sub"] += 1
    await session.flush()

    wanted = [m for n, m in mains.items() if canonical_main(n) in ("Música", "Libros")]
    for main in wanted:
        subs = (
            await session.execute(
                select(SubCategory).where(SubCategory.main_category_id == main.id)
            )
        ).scalars().all()
        for sub in subs:
            template_name = SEEDED_SUB_CATEGORIES.get(sub.name)
            if template_name is None:
                continue
            exists = (
                await session.execute(
                    select(StandardComponent.id)
                    .where(StandardComponent.sub_category_id == sub.id)
                    .limit(1)
                )
            ).first()
            if exists:
                continue
            for order, comp in enumerate(named_template(template_name)):
                session.add(
                    StandardComponent(
                        sub_category_id=sub.id,
                        component_name=comp["name_es"],
                        component_type=comp["role"],
                        key=comp["key"],
                        name_en=comp["name_en"],
                        is_default=comp["default"],
                        sort_order=order,
                    )
                )
                created["components"] += 1
    from api.services.part_type_service import seed_builtin_part_types

    await seed_builtin_part_types(session)
    await session.commit()
    return created
