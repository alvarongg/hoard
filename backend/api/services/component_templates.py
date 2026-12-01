"""Default component templates per catalog kind (catalog format v2).

A component is one physical part of an owned copy. Keys, roles and Spanish
names follow ``CATALOG_FORMAT_V2.md`` verbatim. ``default`` means "normally
included in a complete copy".
"""

from __future__ import annotations

# (key, name_es, name_en, role, default)
_Row = tuple[str, str, str, str, bool]

_TEMPLATES: dict[str, list[_Row]] = {
    "videogame_cartridge": [
        ("cartridge", "Cartucho", "Cartridge", "primary", True),
        ("box", "Caja", "Box", "packaging", True),
        ("manual", "Manual", "Manual", "documentation", True),
        ("tray", "Bandeja / protector interno", "Tray / inner protector", "packaging", True),
        ("inserts", "Insertos", "Inserts", "insert", False),
        ("spine_card", "Spine card / obi", "Spine card / obi", "insert", False),
        ("protective_sleeve", "Funda / bolsa", "Protective sleeve / bag", "accessory", False),
        (
            "registration_card", "Tarjeta de registro / garantía",
            "Registration / warranty card", "documentation", False,
        ),
    ],
    "videogame_disc": [
        ("disc", "Disco", "Disc", "primary", True),
        ("case", "Estuche", "Case", "packaging", True),
        ("manual", "Manual", "Manual", "documentation", True),
        ("inserts", "Insertos", "Inserts", "insert", False),
        ("spine_card", "Spine card / obi", "Spine card / obi", "insert", False),
        (
            "registration_card", "Tarjeta de registro / garantía",
            "Registration / warranty card", "documentation", False,
        ),
    ],
    "videogame_game_key_card": [
        ("game_key_card", "Game-Key Card", "Game-Key Card", "primary", True),
        ("case", "Estuche", "Case", "packaging", True),
        ("inserts", "Insertos", "Inserts", "insert", False),
    ],
    "console": [
        ("console", "Consola", "Console", "primary", True),
        ("box", "Caja", "Box", "packaging", True),
        ("manual", "Manual", "Manual", "documentation", True),
        ("inserts", "Insertos", "Inserts", "insert", False),
        ("tray", "Bandeja / protector interno", "Tray / inner protector", "packaging", True),
        ("bags", "Bolsas", "Bags", "accessory", False),
        ("warranty_card", "Garantía", "Warranty card", "documentation", False),
        (
            "power_supply", "Fuente de alimentación", "Power supply", "accessory", True,
        ),
        ("av_cable", "Cable AV", "AV cable", "accessory", True),
        ("controllers", "Controles", "Controllers", "accessory", True),
        ("accessories", "Accesorios", "Accessories", "accessory", False),
    ],
    "accessory": [
        ("accessory", "Accesorio", "Accessory", "primary", True),
        ("box", "Caja", "Box", "packaging", True),
        ("manual", "Manual", "Manual", "documentation", True),
        ("inserts", "Insertos", "Inserts", "insert", False),
    ],
    "music_vinyl": [
        ("record", "Disco de vinilo", "Vinyl record", "primary", True),
        ("jacket", "Tapa", "Jacket", "packaging", True),
        ("inner_sleeve", "Funda interna", "Inner sleeve", "packaging", True),
        ("insert", "Inserto", "Insert", "insert", False),
        ("obi", "Obi", "Obi strip", "insert", False),
        ("poster", "Póster", "Poster", "accessory", False),
        ("hype_sticker", "Sticker promocional", "Hype sticker", "accessory", False),
    ],
    "music_cd": [
        ("disc", "Disco", "Disc", "primary", True),
        ("case", "Estuche", "Jewel case", "packaging", True),
        ("booklet", "Librillo", "Booklet", "documentation", True),
        ("back_inlay", "Contratapa", "Back inlay", "insert", True),
        ("obi", "Obi", "Obi strip", "insert", False),
        ("slipcase", "Slipcase", "Slipcase", "packaging", False),
    ],
    "book": [
        ("book", "Libro", "Book", "primary", True),
        ("dust_jacket", "Sobrecubierta", "Dust jacket", "packaging", False),
        ("slipcase", "Estuche", "Slipcase", "packaging", False),
        ("obi", "Obi", "Obi strip", "insert", False),
        ("extras", "Extras", "Extras", "accessory", False),
    ],
}

ROLES = frozenset({"primary", "packaging", "documentation", "insert", "accessory"})

#: Sub-category name -> template used to seed ``standard_components``.
SEEDED_SUB_CATEGORIES: dict[str, str] = {
    "Vinilos": "music_vinyl",
    "CDs": "music_cd",
    "Manga": "book",
    "Cómics": "book",
    "Novelas": "book",
    "Libros": "book",
}


def template_for(kind: str | None, media: str | None = None) -> list[dict]:
    """Return the default template for a catalog ``kind`` (+ ``media``)."""
    name: str | None
    if kind == "videogame":
        name = {
            "disc": "videogame_disc",
            "game_key_card": "videogame_game_key_card",
        }.get(media or "", "videogame_cartridge")
    elif kind in ("console", "accessory", "music_vinyl", "music_cd", "book"):
        name = kind
    else:
        name = None
    return named_template(name) if name else []


def named_template(name: str) -> list[dict]:
    """Template by internal name (``music_vinyl``, ``videogame_disc``...)."""
    return [
        {"key": k, "name_es": es, "name_en": en, "role": role, "default": default}
        for k, es, en, role, default in _TEMPLATES[name]
    ]
