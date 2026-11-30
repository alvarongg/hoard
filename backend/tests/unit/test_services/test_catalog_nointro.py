"""No-Intro DAT parsing and release classification for the catalog generator."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import nointro  # noqa: E402

DAT = '''clrmamepro (
\tname "Nintendo - Game Boy"
)

game (
\tname "Tetris (World) (Rev 1)"
\tregion "World"
\trom ( name "Tetris (World) (Rev 1).gb" size 32768 crc 46DF91AD md5 X sha1 Y )
)
game (
\tname "Tetris 2 (USA, Europe) (SGB Enhanced)"
\trom ( name "Tetris 2 (USA, Europe) (SGB Enhanced).gb" size 1 crc AAAA0001 )
)
game (
\tname "Pokemon - Red Version (USA, Europe) (SGB Enhanced)"
\trom ( name "Pokemon - Red Version (USA, Europe) (SGB Enhanced).gb" size 1 crc AAAA0002 )
)
game (
\tname "10-Pin Bowling (USA) (Proto)"
\trom ( name "10-Pin Bowling (USA) (Proto).gb" size 1 crc AAAA0003 )
)
game (
\tname "14 Juillet (World) (Fr)"
\trom ( name "14 Juillet (World) (Fr) (Aftermarket) (Unl).gb" size 1 crc AAAA0004 )
)
game (
\tname "Sachen 4 in 1 (Taiwan)"
\trom ( name "Sachen 4 in 1 (Taiwan) (Unl).gb" size 1 crc AAAA0005 )
)
'''

META = '''clrmamepro ( name "x" )
game (
\tcomment "Tetris (World) (Rev 1)"
\tdeveloper "Nintendo ???"
\trom ( crc 46DF91AD )
)
game (
\tcomment "Tetris (World) (Rev 1)"
\treleaseyear "1989"
\trom ( crc 46DF91AD )
)
'''


def test_parse_dat_reads_games_and_nested_rom() -> None:
    games = nointro.parse_dat(DAT)
    assert len(games) == 6
    assert games[0]["name"] == "Tetris (World) (Rev 1)"
    assert games[0]["rom"]["crc"] == "46DF91AD"


def test_classify_tags() -> None:
    info = nointro.classify_tags(["USA, Europe", "En,Fr,De", "Rev 1", "SGB Enhanced"])
    assert info["regions"] == ["NA", "PAL"]
    assert info["languages"] == ["En", "Fr", "De"]
    assert info["variation"] == ["Rev 1", "SGB Enhanced"]
    assert nointro.is_collectible(["USA", "Rev 1"])
    assert not nointro.is_collectible(["USA", "Proto"])
    assert not nointro.is_collectible(["Europe", "Castlevania Anniversary Collection"])


def test_thumb_name_replaces_unsafe_characters() -> None:
    assert nointro.thumb_name("Tom & Jerry (USA)") == "Tom _ Jerry (USA).png"
    assert nointro.thumb_name("Who? (Japan)") == "Who_ (Japan).png"


def test_group_id_is_stable_across_regions() -> None:
    a = nointro.group_id("gb", "Tetris")
    assert a == nointro.group_id("gb", "Tetris")
    assert a != nointro.group_id("gbc", "Tetris")


def _cache(tmp_path: Path) -> Path:
    db = tmp_path / "libretro-database"
    (db / "no-intro").mkdir(parents=True)
    (db / "no-intro" / "Nintendo - Game Boy.dat").write_text(DAT, encoding="utf-8")
    for field in nointro.META_FIELDS:
        (db / field).mkdir(parents=True)
        (db / field / "Nintendo - Game Boy.dat").write_text(
            META if field in ("developer", "releaseyear") else "", encoding="utf-8"
        )
    (tmp_path / "covers-Nintendo_-_Game_Boy.json").write_text(
        json.dumps(
            {
                "Named_Boxarts": [
                    "Tetris (World) (Rev 1).png",
                    "Pokemon - Red Version (USA, Europe) (SGB Enhanced).png",
                    "Tetris 2 (USA).png",
                ],
                "Named_Titles": [],
                "Named_Snaps": [],
            }
        ),
        encoding="utf-8",
    )
    return tmp_path


def test_build_items_one_per_release_with_metadata_and_images(tmp_path: Path) -> None:
    report: list[str] = []
    items = nointro.build_items(
        system_id="gb", platform_label="Game Boy", dat_system="Nintendo - Game Boy",
        thumbs_repo="Nintendo_-_Game_Boy", cache_dir=_cache(tmp_path),
        use_network=False, report=report,
    )
    by_name = {i["custom_fields"]["no_intro_name"]: i for i in items}
    # Proto and aftermarket dumps are not catalogued; unlicensed retail carts are.
    assert "10-Pin Bowling (USA) (Proto)" not in by_name
    assert "14 Juillet (World) (Fr)" not in by_name
    assert by_name["Sachen 4 in 1 (Taiwan)"]["custom_fields"]["unlicensed"] is True

    tetris = by_name["Tetris (World) (Rev 1)"]
    assert tetris["title"] == "Tetris" and tetris["region"] == "WORLD"
    assert tetris["variation"] == "Rev 1"
    assert tetris["developer"] == "Nintendo"  # "???" placeholder removed
    assert tetris["custom_fields"]["release_year"] == 1989
    assert tetris["custom_fields"]["image_match"] == "exact"
    assert "/Named_Boxarts/Tetris%20%28World%29%20%28Rev%201%29.png" in tetris["cover_image_url"]

    red = by_name["Pokemon - Red Version (USA, Europe) (SGB Enhanced)"]
    assert red["title"] == "Pokemon: Red Version" and red["region"] == "NA/PAL"

    # No exact image for this release: falls back to the same game's box.
    t2 = by_name["Tetris 2 (USA, Europe) (SGB Enhanced)"]
    assert t2["custom_fields"]["image_match"] == "same_game"
    assert by_name["Sachen 4 in 1 (Taiwan)"]["cover_image_url"] is None
    assert any("Proto" in r for r in report)
    assert len({i["external_id"] for i in items}) == len(items)


def test_classify_tags_box_and_game_languages_and_more_countries() -> None:
    info = nointro.classify_tags(["Europe, Russia", "En,Fr,De+En,Es"])
    assert info["regions"] == ["PAL", "RU"]
    assert info["languages"] == ["En", "Fr", "De", "Es"]
    assert info["variation"] == []
