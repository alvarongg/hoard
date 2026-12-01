"""Helpers building catalog format v2 envelopes for tests."""

from __future__ import annotations

import io
import json
import uuid

from PIL import Image

GROUP = str(uuid.UUID(int=42))


def png_bytes(color: tuple[int, int, int] = (200, 30, 30), size: tuple[int, int] = (1200, 900)) -> bytes:
    """A real PNG generated with Pillow (bigger than 800 px to test resizing)."""
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, format="PNG")
    return out.getvalue()


def envelope(
    *,
    cat_id: str = "gameboy",
    name: str = "Game Boy",
    kind: str = "videogame",
    brand: str = "Nintendo",
    platform: str | None = "Game Boy",
    sub_category: str = "Game Boy",
    category: str = "Videojuegos",
    items: list[dict] | None = None,
    components: list[dict] | None = None,
    media: str | None = "cartridge",
) -> bytes:
    data = {
        "schema_version": "2.0",
        "entity_type": "catalog",
        "catalog": {
            "id": cat_id,
            "name": name,
            "system": cat_id,
            "version": "1.0.0",
            "kind": kind,
            "brand": brand,
            "platform": platform,
            "media": media,
            "components": components or [],
            "target_sub_category": {"category": category, "sub_category": sub_category},
        },
        "items": items if items is not None else default_items(),
    }
    return json.dumps(data).encode()


def default_items() -> list[dict]:
    return [
        {
            "external_id": "gb:1",
            "title": "Tetris",
            "region": "NA",
            "language": "En",
            "publisher": "Nintendo",
            "developer": "Bullet-Proof Software",
            "release_year": 1989,
            "related_items_group": GROUP,
            "images": [
                {"url": "https://img.example.test/tetris-na.png", "type": "box_front"},
                {"url": "https://img.example.test/tetris-na-back.png", "type": "box_back"},
            ],
            "custom_fields": {"platform": "Game Boy", "genre": "Puzzle"},
        },
        {
            "external_id": "gb:2",
            "title": "Tetris",
            "region": "PAL",
            "language": "En,Fr",
            "publisher": "Nintendo",
            "release_year": 1990,
            "variation": "Rev A",
            "related_items_group": GROUP,
            "images": [{"url": "https://img.example.test/tetris-pal.png", "type": "box_front"}],
            "custom_fields": {"platform": "Game Boy", "genre": "Puzzle"},
        },
        {
            "external_id": "gb:3",
            "title": "Pokémon Red",
            "region": "NA/PAL",
            "language": "En",
            "publisher": "Nintendo",
            "developer": "Game Freak",
            "release_year": 1998,
            "custom_fields": {"platform": "Game Boy Color", "genre": "RPG"},
        },
        {
            "external_id": "gb:4",
            "title": "Bible Adventures",
            "region": "NA",
            "release_year": 1991,
            "custom_fields": {"platform": "Game Boy", "unlicensed": True, "genre": "Adventure"},
        },
    ]


def vinyl_envelope() -> bytes:
    return envelope(
        cat_id="vinyl-x", name="Vinilos X", kind="music_vinyl", brand="Blue Note",
        platform=None, sub_category="Vinilos", category="Música", media=None,
        items=[
            {
                "external_id": "v:1", "title": "Kind of Blue", "country": "US",
                "release_year": 1959, "custom_fields": {"label": "Columbia", "format": "LP"},
            },
            {
                "external_id": "v:2", "title": "Blue Train", "country": "UK",
                "release_year": 1957, "custom_fields": {"label": "Blue Note", "format": "LP"},
            },
        ],
    )
