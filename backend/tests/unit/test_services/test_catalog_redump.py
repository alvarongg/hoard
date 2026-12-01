"""Redump parsing, disc grouping and v2 item fields for the catalog generator."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import nointro, redump  # noqa: E402

DAT = '''clrmamepro (
\tname "Sony - PlayStation"
)

game (
\tname "Final Fantasy VII (USA) (Disc 1)"
\tserial "SCUS-94163"
\trom ( name "Final Fantasy VII (USA) (Disc 1) (Track 01).bin" size 1 crc AAAA0001 serial "SCUS-94163" )
\trom ( name "Final Fantasy VII (USA) (Disc 1) (Track 02).bin" size 1 crc AAAA00FF )
)
game (
\tname "Final Fantasy VII (USA) (Disc 2)"
\tserial "SCUS-94164"
\trom ( name "Final Fantasy VII (USA) (Disc 2).bin" size 1 crc AAAA0002 )
)
game (
\tname "Final Fantasy VII (USA) (Disc 2)"
\tserial "SCUS-94164-1"
\trom ( name "Final Fantasy VII (USA) (Disc 2).bin" size 1 crc AAAA0002 )
)
game (
\tname "Final Fantasy VII (USA) (Disc 3)"
\trom ( name "Final Fantasy VII (USA) (Disc 3).bin" size 1 crc AAAA0003 )
)
game (
\tname "Crash Bandicoot (USA)"
\trom ( name "Crash Bandicoot (USA).bin" size 1 crc BBBB0001 )
)
game (
\tname "Crash Bandicoot (USA) (Rev 1)"
\trom ( name "Crash Bandicoot (USA) (Rev 1).bin" size 1 crc BBBB0002 )
)
game (
\tname "Spyro (USA) (Demo)"
\trom ( name "Spyro (USA) (Demo).bin" size 1 crc CCCC0001 )
)
game (
\tname "Game (Europe) (Sampler)"
\trom ( name "Game (Europe) (Sampler).bin" size 1 crc CCCC0002 )
)
'''


def _write(tmp_path: Path, name: str, text: str) -> None:
    path = tmp_path / "libretro-database" / "redump" / f"{name}.dat"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_edition_name_strips_disc_tag() -> None:
    assert redump.edition_name("Game", ["USA", "Disc 2", "Rev 1"]) == ("Game (USA) (Rev 1)", 2)
    assert redump.edition_name("Game", ["USA", "Disc 1 of 2"]) == ("Game (USA)", 1)
    assert redump.edition_name("Game", ["USA"]) == ("Game (USA)", None)


def test_group_editions_new_pressing_starts_new_edition() -> None:
    entries = [
        {"key": "A", "disc": 1, "crc": "1"}, {"key": "A", "disc": 2, "crc": "2"},
        {"key": "A", "disc": 1, "crc": "3"}, {"key": "B", "disc": None, "crc": "4"},
    ]
    groups = redump.group_editions(entries)
    assert [[e["crc"] for e in g] for g in groups] == [["1", "2"], ["3"], ["4"]]


def test_build_items_groups_discs_and_excludes_demos(tmp_path: Path) -> None:
    _write(tmp_path, "Sony - PlayStation", DAT)
    thumbs = nointro.ThumbIndex.__new__(nointro.ThumbIndex)
    thumbs.repo = "Sony_-_PlayStation"
    boxart = {"Final Fantasy VII (USA) (Disc 1).png", "Crash Bandicoot (USA).png"}
    thumbs.files = {"Named_Boxarts": boxart, "Named_Titles": {"Crash Bandicoot (USA).png"},
                    "Named_Snaps": set()}
    from scripts.gen_catalog import covers
    thumbs.indexes = {k: covers.build_index(sorted(v)) for k, v in thumbs.files.items()}
    report: list[str] = []
    items = redump.build_items(
        system_id="psx", platform_label="PlayStation", dat_system="Sony - PlayStation",
        thumbs_repo="Sony_-_PlayStation", cache_dir=tmp_path, use_network=False, report=report,
        thumbs=thumbs,
    )
    by_title = {i["title"]: i for i in items}
    assert set(by_title) == {"Final Fantasy VII", "Crash Bandicoot"}
    assert len(items) == 3  # FF7 (3 discs), Crash, Crash Rev 1
    ff7 = by_title["Final Fantasy VII"]
    assert ff7["external_id"] == "redump:psx:AAAA0001"
    assert [d["disc"] for d in ff7["custom_fields"]["discs"]] == [1, 2, 3]
    assert ff7["custom_fields"]["disc_count"] == 3
    assert ff7["custom_fields"]["discs"][1]["serial"] == "SCUS-94164"
    assert ff7["images"][0]["type"] == "box_front"
    assert ff7["region"] == "NA"
    assert ff7["variation"] is None  # "Disc N" lives in custom_fields.discs
    crash = [i for i in items if i["title"] == "Crash Bandicoot"]
    exact = next(i for i in crash if not i["variation"])
    assert [im["type"] for im in exact["images"]] == ["box_front", "title_screen"]
    assert exact["custom_fields"]["image_match"] == "exact"
    rev = next(i for i in crash if i["variation"] == "Rev 1")
    assert rev["custom_fields"]["image_match"] == "same_game"
    assert any("Demo" in line for line in report)
    assert any("Sampler" in line for line in report)


def test_excluded_tags_cover_digital_and_non_retail() -> None:
    for tag in ("Digital", "PSN", "Download Play", "UMD Video", "Satellaview", "Demo", "Beta"):
        assert not nointro.is_collectible(["USA", tag])
    assert nointro.is_collectible(["USA", "Rev 1", "Unl"])
