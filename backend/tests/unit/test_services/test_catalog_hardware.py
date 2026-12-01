"""Hardware catalog generator: Wikipedia section parsers, curated merge, images, output."""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import hardware as hw  # noqa: E402

REPO = Path(__file__).resolve().parents[4]

# Recorded wikitext fixtures (trimmed from en.wikipedia.org, no network in tests).
PS1_WT = """Intro text with SCPH-1000 mentioned once. The original Japanese launch model (SCPH-1000),
released on 3 December 1994, was the only model with an S-Video port.

==Comparison of models==
{| class="wikitable"
! Model !! Region !! Release date !! Color
|-
| [[SCPH-1001]] || NA || 1995-09-09 || Original (grey)
|-
| SCPH-1002<ref>x</ref> || PAL || 1995-09-29 || Original (grey)
|-
| SCPH-5903 || Asia || 1997 || {{nowrap|Original (white)}}
|}

==Colors==
* SCPH-9001 in Gray, 1999
* A long unrelated bullet without any model code at all
==See also==
* SCPH-9999 (ignored section)
"""

GBA_WT = """==Hardware revisions==
In early 2003, Nintendo introduced the SP (AGS-001). A backlit AGS-101 followed in 2005.
"""


def _cfg(pid: str) -> dict:
    return hw.PLATFORMS[pid]


def test_clean_wikitext_strips_markup_and_refs() -> None:
    raw = "'''[[Sony|Sony Corp]]''' [[PlayStation (console)|PS1]]<ref>x</ref> {{nowrap|a b}}&nbsp;c"
    assert hw.clean_wikitext(raw) == "Sony Corp PS1 a b c"


def test_split_sections_and_tables() -> None:
    secs = dict(hw.split_sections(PS1_WT))
    assert "Comparison of models" in secs and "Colors" in secs
    tables = hw.parse_tables(secs["Comparison of models"])
    assert tables[0]["headers"] == ["Model", "Region", "Release date", "Color"]
    assert tables[0]["rows"][1] == ["SCPH-1002", "PAL", "1995-09-29", "Original (grey)"]
    assert tables[0]["rows"][2][3] == "Original (white)"


def test_parse_bullets() -> None:
    body = dict(hw.split_sections(PS1_WT))["Colors"]
    assert hw.parse_bullets(body)[0] == "SCPH-9001 in Gray, 1999"


def test_wiki_records_table_bullet_mention_and_ignored_sections() -> None:
    recs = hw.wiki_records("psx", _cfg("psx"), {"PlayStation models": PS1_WT})
    by_kind = {k: [r for r in recs if r["kind"] == k] for k in ("table", "bullet", "mention")}
    assert [r["code"] for r in by_kind["table"]] == ["SCPH-1001", "SCPH-1002", "SCPH-5903"]
    assert by_kind["table"][1]["year"] == 1995
    assert by_kind["table"][2]["color"] == "Original (white)"
    assert [r["code"] for r in by_kind["bullet"]] == ["SCPH-9001"]  # no-code bullet dropped
    assert any(r["code"] == "SCPH-1000" for r in by_kind["mention"])
    assert all(r["code"] != "SCPH-9999" for r in recs)  # "See also" skipped


def test_wiki_items_region_from_sony_code_and_best_record_wins() -> None:
    recs = hw.wiki_records("psx", _cfg("psx"), {"PlayStation models": PS1_WT})
    items = {i["custom_fields"]["model_number"]: i for i in hw.wiki_items("psx", _cfg("psx"), recs)}
    assert items["SCPH-1000"]["region"] == "JP"
    assert items["SCPH-1001"]["region"] == "NA"
    assert items["SCPH-1002"]["region"] == "PAL"
    assert items["SCPH-5903"]["region"] == "ASIA"
    assert items["SCPH-1001"]["custom_fields"]["source"] == "wikipedia"
    assert items["SCPH-1001"]["custom_fields"]["wikipedia_article"] == "PlayStation models"
    assert items["SCPH-1001"]["custom_fields"]["source_url"].startswith("https://en.wikipedia.org/wiki/")


def test_gba_code_mentions() -> None:
    recs = hw.wiki_records("gba", _cfg("gba"), {"Game Boy Advance SP": GBA_WT})
    assert sorted({r["code"] for r in recs}) == ["AGS-001", "AGS-101"]
    assert {r["code"]: r["year"] for r in recs}["AGS-001"] == 2003


def test_merge_curated_wins_and_dedupes() -> None:
    cfg = _cfg("psx")
    curated = hw.curated_items("psx", cfg, {"rows": [
        {"model": "PlayStation", "c": "SCPH-1001", "r": "NA", "col": "Gray", "y": 1995, "ref": "u"}]})
    recs = hw.wiki_records("psx", cfg, {"PlayStation models": PS1_WT})
    other = hw.wiki_items("psx", cfg, recs)
    merged, verified = hw.merge_items(curated, other)
    codes = [i["custom_fields"]["model_number"] for i in merged]
    assert codes.count("SCPH-1001") == 1  # not duplicated by the Wikipedia row
    assert verified == 1 and merged[0]["custom_fields"]["wikipedia_verified"] is True
    assert merged[0]["custom_fields"]["source"] == "curated"
    assert {"SCPH-1000", "SCPH-1002", "SCPH-5903", "SCPH-9001"} <= set(codes)


def test_merge_key_model_region_color_for_external_imports() -> None:
    a = {"region": "JP", "custom_fields": {"model_number": "CGB-001", "color": "Berry", "source": "curated"}}
    b = {"region": "jp", "custom_fields": {"model_number": "CGB 001", "color": "berry", "source": "export"}}
    c = {"region": "JP", "custom_fields": {"model_number": "CGB-001", "color": "Teal", "source": "export"}}
    assert hw.item_key(a) == hw.item_key(b) != hw.item_key(c)
    merged, _ = hw.merge_items([a], [b, c])
    assert len(merged) == 2


def test_curated_title_and_fields() -> None:
    cfg = _cfg("gameboy")
    (it,) = hw.curated_items("gameboy", cfg, {"manufacturer": "Nintendo", "ref": "http://r", "rows": [
        {"model": "Game Boy Color", "c": "CGB-001", "r": "JP", "col": "Berry", "y": 1998}]})
    assert it["title"] == "Game Boy Color CGB-001 Berry (JP)"
    assert it["custom_fields"]["model_number"] == "CGB-001"
    assert it["custom_fields"]["color"] == "Berry"
    assert it["custom_fields"]["source"] == "curated"
    assert it["custom_fields"]["source_url"] == "http://r"
    assert it["release_year"] == 1998


def test_image_title_matching_is_strict() -> None:
    ok = hw.title_matches("File:Nintendo 3DS XL SPR-001 Silver.jpg", code="SPR-001", name="Nintendo 3DS XL",
                          color="Silver")
    assert ok
    # bare code inside unrelated text must not match ("red 001"), nor logos / sibling consoles
    assert not hw.title_matches("File:Belly dance red 001.jpg", code="RED-001", name="New Nintendo 3DS XL",
                                color=None)
    assert not hw.title_matches("File:PlayStation classic logo gray.jpg", code=None, name="PlayStation",
                                color="gray")
    assert not hw.title_matches("File:PlayStation Vita front.jpg", code=None, name="PlayStation", color=None,
                                rivals={"PlayStation Vita"})
    assert hw.title_matches("File:Game Boy Color Atomic Purple.jpg", code=None, name="Game Boy Color",
                            color="Atomic Purple")
    assert not hw.title_matches("File:Game Boy Color Atomic Purple.svg", code=None, name="Game Boy Color",
                                color="Atomic Purple")


def test_finalize_groups_ids_and_limits() -> None:
    cfg = _cfg("gameboy")
    items = hw.curated_items("gameboy", cfg, {"rows": [
        {"model": "Game Boy Color", "c": "CGB-001", "r": "JP", "col": "Berry", "y": 1998},
        {"model": "Game Boy Color", "c": "CGB-001", "r": "JP", "col": "Berry", "y": 1998, "ed": "dup"},
        {"model": "Game Boy Pocket", "c": "MGB-001", "r": "NA", "col": "Black", "y": 1996}]})
    doc = hw.finalize("gameboy", cfg, items)
    cat = doc["catalog"]
    assert cat["id"] == "hw-gameboy" and cat["kind"] == "console"
    assert cat["target_sub_category"] == {"category": "Videojuegos", "sub_category": "Game Boy"}
    primaries = [c for c in cat["components"] if c["role"] == "primary"]
    assert len(primaries) == 1 and primaries[0]["key"] == "console"
    ids = [i["external_id"] for i in doc["items"]]
    assert len(set(ids)) == 3
    groups = {i["title"].split()[2]: i["related_items_group"] for i in doc["items"]}
    assert len({i["related_items_group"] for i in doc["items"] if "Color" in i["title"]}) == 1
    assert groups["Color"] != groups["Pocket"]
    assert doc["items"][0]["related_items_group"] == str(uuid.uuid5(hw._NS, "hw:gameboy:Game Boy Color"))


def test_committed_catalogs_are_consistent() -> None:
    cat_dir = REPO / "catalogs"
    manifest = {c["id"]: c for c in json.loads((cat_dir / "manifest.json").read_text())["catalogs"]}
    files = sorted(cat_dir.glob("hw-*.v1.json"))
    assert len(files) == len(hw.PLATFORMS)
    for f in files:
        doc = json.loads(f.read_text(encoding="utf-8"))
        cid = doc["catalog"]["id"]
        assert manifest[cid]["item_count"] == len(doc["items"])
        ids = [i["external_id"] for i in doc["items"]]
        assert len(ids) == len(set(ids)), cid
        for i in doc["items"]:
            assert len(i["title"]) <= 500 and len(i["region"] or "") <= 50 and len(i["variation"] or "") <= 200
            assert i["custom_fields"].get("source") in ("curated", "wikipedia", "consolevariations.com")
            if i["images"]:
                assert i["cover_image_url"] == i["images"][0]["url"]
                assert i["images"][0]["source"].startswith(("Wikimedia Commons", "consolevariations.com"))


def test_curated_data_never_invents_model_numbers_shape() -> None:
    for pid in hw.PLATFORMS:
        data = hw.load_curated(pid)
        assert data["rows"], pid
        for r in data["rows"]:
            assert r.get("model") and (r.get("c") is None or isinstance(r["c"], str))
