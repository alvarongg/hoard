"""Platform config and v2 output checks for the catalog generator."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import build, nointro, platforms  # noqa: E402

EXPECTED_IDS = {
    "nes", "fds", "snes", "vb", "n64", "n64dd", "gc", "wii", "wiiu", "switch", "switch2",
    "gameboy", "gba", "nds", "3ds", "pokemini", "sg1000", "sms", "gg", "genesis", "segacd",
    "32x", "saturn", "dreamcast", "pico", "neogeo", "neogeocd", "ngp", "psx", "ps2", "ps3", "psp",
}
MEDIA = {"cartridge", "disc", "card", "game_key_card", "mixed"}


def test_every_catalog_id_is_configured_once() -> None:
    ids = platforms.all_ids()
    assert len(ids) == len(set(ids))
    assert set(ids) == EXPECTED_IDS
    assert set(platforms.UNAVAILABLE) == {"vita"}


def test_platform_entries_are_complete() -> None:
    for cid, cfg in platforms.PLATFORMS.items():
        assert cfg["id"] == cid
        assert cfg["source"] in {"nointro", "redump", "wikipedia"}
        assert cfg["brand"] in {"Nintendo", "Sega", "Sony", "SNK"}
        assert cfg["media"] in MEDIA
        assert cfg["template"] in platforms.COMPONENT_TEMPLATES
        if cfg["source"] == "wikipedia":
            assert cfg["wiki_page"]
        else:
            assert cfg["parts"]
            for part in cfg["parts"]:
                assert {"id", "label", "dat", "thumbs"} <= set(part)


def test_gameboy_and_gba_keep_their_part_ids() -> None:
    assert [p["id"] for p in platforms.PLATFORMS["gameboy"]["parts"]] == ["gb", "gbc"]
    assert [p["id"] for p in platforms.PLATFORMS["gba"]["parts"]] == ["gba"]
    assert platforms.PLATFORMS["nes"]["version"] == "2.0.0"
    assert platforms.PLATFORMS["genesis"]["version"] == "2.0.0"


def test_component_templates_have_exactly_one_primary() -> None:
    for name, template in platforms.COMPONENT_TEMPLATES.items():
        assert sum(1 for c in template if c["role"] == "primary") == 1, name
        assert len({c["key"] for c in template}) == len(template)
    assert [c["key"] for c in platforms.COMPONENT_TEMPLATES["game_key_card"]] == [
        "game_key_card", "case", "inserts"]


def test_envelope_is_v2() -> None:
    cfg = platforms.PLATFORMS["snes"]
    env = build.envelope(cfg, [])
    cat = env["catalog"]
    assert env["schema_version"] == "2.0"
    assert cat["kind"] == "videogame" and cat["brand"] == "Nintendo"
    assert cat["platform"] == "SNES / Super Famicom" and cat["media"] == "cartridge"
    assert cat["target_sub_category"]["category"] == "Videojuegos"
    assert cat["components"][0]["key"] == "cartridge"


def test_images_for_exact_release_lists_every_kind_best_first() -> None:
    from scripts.gen_catalog import covers
    files = {"Named_Boxarts": {"Tetris (World).png"}, "Named_Titles": {"Tetris (World).png"},
             "Named_Snaps": {"Tetris (World).png"}}
    indexes = {k: covers.build_index(sorted(v)) for k, v in files.items()}
    images, match = nointro.images_for(["Tetris (World)"], "Tetris", "WORLD", "Repo", files, indexes)
    assert match == "exact"
    assert [i["type"] for i in images] == ["box_front", "title_screen", "screenshot"]
    assert all(i["source"] == "libretro-thumbnails" for i in images)


def test_make_item_v2_fields_and_cover() -> None:
    info = nointro.classify_tags(["USA", "En,Fr", "Rev 1"])
    images = [{"url": "https://x/y.png", "type": "box_front", "source": "libretro-thumbnails"}]
    item = nointro.make_item(
        prefix="nointro", system_id="nes", platform_label="NES / Famicom", name="Game (USA) (Rev 1)",
        head="Game", info=info, crc="ABCD0001", meta={"releaseyear": "1990"}, images=images,
        match="exact", source_label="No-Intro", name_key="no_intro_name",
    )
    assert item["external_id"] == "nointro:nes:ABCD0001"
    assert item["release_year"] == 1990
    assert item["cover_image_url"] == images[0]["url"]
    assert item["images"] == images
    assert item["variation"] == "Rev 1"
    assert item["language"] == "En,Fr"


def test_enforce_limits_truncates_and_keeps_cover_in_sync() -> None:
    long_url = "https://x/" + "a" * 1100
    item = {"external_id": "e", "title": "t" * 600, "developer": "d" * 300,
            "images": [{"url": long_url, "type": "box_front", "source": "s"},
                       {"url": "https://x/ok.png", "type": "title_screen", "source": "s"}],
            "cover_image_url": long_url}
    report: list[str] = []
    build.enforce_limits([item], report)
    assert len(item["title"]) == 500 and len(item["developer"]) == 200
    assert item["cover_image_url"] == "https://x/ok.png"
    assert len(report) == 3
