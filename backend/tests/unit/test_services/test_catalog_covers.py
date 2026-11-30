"""Box-art matching for the catalog generator."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import covers  # noqa: E402

NAMES = {
    "Named_Boxarts": [
        "Legend of Zelda, The (USA).png",
        "Legend of Zelda, The (USA) (Rev 1).png",
        "Castlevania - Bloodlines (USA).png",
        "Castlevania - Bloodlines (USA) (Beta).png",
        "Sonic the Hedgehog (Japan, Korea).png",
        "Sonic the Hedgehog (USA, Europe).png",
        "Super Mario Bros. (World).png",
        "Weird Hack [h].png",
        "3 in 1 (2001)(WebSoft Productions)(PD).png",
    ],
    "Named_Titles": ["Obscure Game (Japan).png"],
    "Named_Snaps": ["Only Snap (USA).png"],
}


def test_normalize_title_handles_articles_punctuation_and_accents() -> None:
    n = covers.normalize_title
    assert n("The Legend of Zelda") == n("Legend of Zelda, The")
    assert n("Castlevania: Bloodlines") == n("Castlevania - Bloodlines")
    assert n("Kōshien") == n("Koshien")
    assert n("Tom & Jerry") == n("Tom and Jerry")


def test_parse_name_rejects_unofficial_dumps() -> None:
    assert covers.parse_name("Foo (USA) (Beta).png") is None
    assert covers.parse_name("Foo [h].png") is None
    assert covers.parse_name("Foo (2001)(PD).png") is None
    assert covers.parse_name("Foo (USA) (Rev 1).png") == ("Foo", ["USA", "Rev 1"])


def test_pick_prefers_item_region_then_fallback() -> None:
    idx = covers.build_index(NAMES["Named_Boxarts"])
    assert covers.pick(idx, "Sonic the Hedgehog", "JP") == "Sonic the Hedgehog (Japan, Korea).png"
    assert covers.pick(idx, "Sonic the Hedgehog", "NA") == "Sonic the Hedgehog (USA, Europe).png"
    assert covers.pick(idx, "Super Mario Bros.", "PAL") == "Super Mario Bros. (World).png"
    assert covers.pick(idx, "Unknown Game", None) is None


def test_apply_covers_uses_kind_fallback() -> None:
    items = [
        {"title": "Castlevania: Bloodlines", "region": "NA"},
        {"title": "Obscure Game", "region": "JP"},
        {"title": "Only Snap", "region": "NA"},
        {"title": "Nothing Here", "region": None},
    ]
    assert covers.apply_covers(items, "genesis", NAMES) == 3
    assert "/Named_Boxarts/Castlevania%20-%20Bloodlines%20%28USA%29.png" in items[0][
        "cover_image_url"
    ].replace("%28", "%28")
    assert "/Named_Titles/" in items[1]["cover_image_url"]
    assert "/Named_Snaps/" in items[2]["cover_image_url"]
    assert items[3]["cover_image_url"] is None


def test_clean_title() -> None:
    assert covers.clean_title("Legend of Zelda, The") == "The Legend of Zelda"
    assert covers.clean_title("Castlevania - Bloodlines") == "Castlevania: Bloodlines"


def test_extra_items_add_only_missing_titles() -> None:
    have = {covers.normalize_title("Super Mario Bros.")}
    extra = covers.extra_items("nes", NAMES, have)
    titles = {e["title"] for e in extra}
    assert "Super Mario Bros." not in titles
    assert {"The Legend of Zelda", "Castlevania: Bloodlines", "Sonic the Hedgehog"} <= titles
    assert all(e["cover_image_url"] and e["external_id"].startswith("nointro:nes:") for e in extra)
    sonic = next(e for e in extra if e["title"] == "Sonic the Hedgehog")
    assert sonic["custom_fields"]["released_regions"] == ["JP", "NA", "PAL"]
