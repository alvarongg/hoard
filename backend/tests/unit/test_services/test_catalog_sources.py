"""Sources, page URLs, PriceCharting slugs, fuzzy normalizer and Wikipedia image acceptance (no network)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import (  # noqa: E402
    fuzzy,
    hwsources,
    nointro,
    pricecharting,
    sources,
    wikiimages,
)

# ----------------------------- PriceCharting -----------------------------


def test_slugify_documented_rule() -> None:
    assert pricecharting.slugify_title("Tetris") == "tetris"
    assert pricecharting.slugify_title("Pokémon Red Version") == "pokemon-red-version"
    assert pricecharting.slugify_title("Super Mario Bros. 3") == "super-mario-bros-3"
    assert pricecharting.slugify_title("Tom & Jerry") == "tom-and-jerry"
    assert pricecharting.slugify_title("Assassin's Creed II: Revelations") == "assassins-creed-ii-revelations"
    assert pricecharting.slugify_title("Legend of Zelda, The - A Link to the Past") == \
        "legend-of-zelda-the-a-link-to-the-past"
    assert pricecharting.slugify_title("  !!! ") == ""


def test_console_slug_regions_and_exceptions() -> None:
    assert pricecharting.console_slug("gb", "NA") == "gameboy"
    assert pricecharting.console_slug("gb", None) == "gameboy"
    assert pricecharting.console_slug("gbc", "NA/PAL") == "gameboy-color"      # NA wins
    assert pricecharting.console_slug("gb", "PAL") == "pal-gameboy"
    assert pricecharting.console_slug("n64", "JP") == "jp-nintendo-64"
    assert pricecharting.console_slug("snes", "JP") == "jp-super-famicom"
    assert pricecharting.console_slug("nes", "JP") == "jp-famicom"
    assert pricecharting.console_slug("ps2", "PAL/JP") == "pal-playstation-2"
    assert pricecharting.console_slug("ps2", "KR") is None                     # no documented slug
    assert pricecharting.console_slug("pokemini", "NA") is None                # platform without slug
    assert pricecharting.console_slug("sufami", "JP") is None


def test_link_is_unverified_candidate() -> None:
    assert pricecharting.link("gb", "NA", "Tetris") == {
        "site": "pricecharting", "url": "https://www.pricecharting.com/game/gameboy/tetris", "verified": False}
    assert pricecharting.link("pico", "NA", "Anything") is None
    assert pricecharting.link("gb", "NA", "???") is None


def test_hardware_part_and_title_region_tag() -> None:
    assert pricecharting.hardware_part("gameboy", "Game Boy Color") == "gbc"
    assert pricecharting.hardware_part("gameboy", "Game Boy Pocket") == "gb"
    assert pricecharting.hardware_part("genesis", "32X") == "32x"
    assert pricecharting.hardware_part("snes", "SNES / Super Famicom") == "snes"
    link = pricecharting.hardware_link("gameboy", "Game Boy Color", "NA/PAL", "Game Boy Color CGB-001 Berry (NA/PAL)")
    assert link["url"] == "https://www.pricecharting.com/game/gameboy-color/game-boy-color-cgb-001-berry"


# ----------------------------- sources / page URLs -----------------------------


def test_dat_and_github_page_urls() -> None:
    assert sources.dat_url("no-intro", "Nintendo - Game Boy") == (
        "https://github.com/libretro/libretro-database/blob/master/metadat/no-intro/Nintendo%20-%20Game%20Boy.dat")
    raw = "https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy/master/Named_Boxarts/Tetris%20%28World%29.png"
    page, label = sources.file_page_url(raw)
    assert page == ("https://github.com/libretro-thumbnails/Nintendo_-_Game_Boy/blob/master/"
                    "Named_Boxarts/Tetris%20%28World%29.png")
    assert label == "Named_Boxarts/Tetris (World).png"


def test_wikimedia_file_pages() -> None:
    assert sources.file_page_url("https://upload.wikimedia.org/wikipedia/en/b/bb/Some_cover.jpg")[0] == \
        "https://en.wikipedia.org/wiki/File:Some_cover.jpg"
    thumb = "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/1995_Game_Boy_%28x%29.jpg/960px-1995.jpg"
    assert sources.file_page_url(thumb)[0] == "https://commons.wikimedia.org/wiki/File:1995_Game_Boy_%28x%29.jpg"
    assert sources.file_page_url("https://cdn.consolevariations.com/x.jpg") is None


def test_add_image_pages_creates_image_sources() -> None:
    item = {"images": [{"url": "https://raw.githubusercontent.com/libretro-thumbnails/R/master/Named_Boxarts/A.png",
                        "type": "box_front", "source": "libretro-thumbnails"}]}
    sources.add_image_pages(item)
    assert item["images"][0]["page_url"].startswith("https://github.com/libretro-thumbnails/R/blob/master/")
    assert item["sources"] == [{"name": "libretro-thumbnails: Named_Boxarts/A.png",
                                "url": item["images"][0]["page_url"], "kind": "image"}]


def test_make_item_emits_dat_metadata_and_pricecharting() -> None:
    item = nointro.make_item(
        prefix="nointro", system_id="gb", platform_label="Game Boy", name="Tetris (World)", head="Tetris",
        info={"regions": ["NA"], "countries": [], "languages": [], "variation": [], "unlicensed": False},
        crc="46DF91AD", meta={"developer": "Nintendo", "genre": "Puzzle"},
        images=[{"url": "https://raw.githubusercontent.com/libretro-thumbnails/R/master/Named_Boxarts/Tetris.png",
                 "type": "box_front", "source": "libretro-thumbnails"}],
        match="exact", source_label="No-Intro via libretro-database", name_key="no_intro_name",
        dat_system="Nintendo - Game Boy",
    )
    by_kind = {(s["kind"], s["name"]) for s in item["sources"]}
    assert ("data", "No-Intro DAT (Nintendo - Game Boy)") in by_kind
    assert ("metadata", "libretro metadata: developer (Nintendo - Game Boy)") in by_kind
    assert ("metadata", "libretro metadata: genre (Nintendo - Game Boy)") in by_kind
    assert not any("publisher" in s["name"] for s in item["sources"])
    assert any(s["kind"] == "image" for s in item["sources"])
    assert item["external_links"][0]["url"] == "https://www.pricecharting.com/game/gameboy/tetris"
    assert item["images"][0]["page_url"].endswith("/Named_Boxarts/Tetris.png")


def test_hardware_item_sources() -> None:
    item = {"title": "Game Boy Pocket MGB-001 Silver (NA)", "region": "NA", "images": [
        {"url": "https://cdn.consolevariations.com/a.jpg", "type": "console", "source": "consolevariations.com"}],
        "custom_fields": {"platform": "Game Boy Pocket", "source": "consolevariations.com",
                          "source_url": "https://consolevariations.com/collectibles/gbp",
                          "wikipedia_article": "Game Boy", "wikipedia_verified": True}}
    hwsources.enrich_item(item, "gameboy")
    names = {(s["kind"], s["url"]) for s in item["sources"]}
    assert ("data", "https://consolevariations.com/collectibles/gbp") in names
    assert ("metadata", "https://en.wikipedia.org/wiki/Game_Boy") in names
    assert item["images"][0]["page_url"] == "https://consolevariations.com/collectibles/gbp"
    assert item["external_links"][0]["url"].startswith("https://www.pricecharting.com/game/gameboy/game-boy-pocket")


# ----------------------------- fuzzy normalizer -----------------------------


def test_strict_key_normalizations() -> None:
    k = fuzzy.strict_key
    assert k("Sonic & Knuckles") == k("Sonic and Knuckles")
    assert k("Final Fantasy VII") == k("Final Fantasy 7")
    assert k("Legend of Zelda, The") == k("The Legend of Zelda")
    assert k("Borderlands 2: Game of the Year Edition") == k("Borderlands 2")
    assert k("Pokémon Crystal") == k("Pokemon Crystal")
    assert k("Tetris (Rev 1) (v1.1)") == k("Tetris")


def test_strict_key_does_not_merge_different_games() -> None:
    k = fuzzy.strict_key
    assert k("Mega Man X") != k("Mega Man 10")           # I, V and X stay as letters
    assert k("Sega Rally Revo") != k("Sega Rally")        # 'Rev' prefix must not be eaten
    assert k("Sniper Elite V2") != k("Sniper Elite")
    assert k("Street Fighter II") != k("Street Fighter III")


def test_fuzzy_index_is_per_repo_and_prefers_region() -> None:
    names = {"Named_Boxarts": ["Final Fantasy VII (Europe).png", "Final Fantasy VII (USA).png",
                               "Final Fantasy VII (USA) (Demo).png"], "Named_Titles": [], "Named_Snaps": []}
    idx = fuzzy.build_fuzzy_index(names)
    assert fuzzy.pick_fuzzy(idx, "Final Fantasy 7", "NA") == [("Named_Boxarts", "Final Fantasy VII (USA).png")]
    assert fuzzy.pick_fuzzy(idx, "Final Fantasy 7", "PAL") == [("Named_Boxarts", "Final Fantasy VII (Europe).png")]
    assert fuzzy.pick_fuzzy(idx, "Final Fantasy 8", "NA") == []


# ----------------------------- Wikipedia image acceptance -----------------------------

INFOBOX = "{{Infobox video game\n| title = X\n| platforms = [[PlayStation 3]], [[Xbox 360]]\n| released = 2010\n}}"


def test_platforms_of_reads_video_game_infobox_only() -> None:
    assert "PlayStation 3" in wikiimages.platforms_of(INFOBOX)
    assert wikiimages.platforms_of("{{Infobox film\n| name = Top Gun\n}}") is None
    assert wikiimages.platforms_of("{{Infobox video game series\n| platforms = x\n}}") is None


def _rec(title: str, platforms: str = "[[PlayStation 3]]", infobox: bool = True) -> dict:
    return {"title": title, "infobox": infobox, "platforms": platforms, "image": "https://x/y.jpg"}


def test_accept_requires_platform_title_and_infobox() -> None:
    assert wikiimages.accept(_rec("Blades of Time"), "Blades of Time", "ps3")
    assert wikiimages.accept(_rec("F1 2012 (video game)"), "F1 2012", "ps3")       # parenthetical dropped
    assert not wikiimages.accept(_rec("Blades of Time"), "Blades of Time", "ps2")  # platform not listed
    assert not wikiimages.accept(_rec("List of Top Gun video games"), "Top Gun", "ps3")
    assert not wikiimages.accept(_rec("Top Gun", infobox=False), "Top Gun", "ps3")  # film article
    assert not wikiimages.accept(_rec("Sega Rally Championship"), "Sega Rally Revo", "ps3")
    assert not wikiimages.accept(None, "X", "ps3")
    assert not wikiimages.accept(_rec("X"), "X", "unknown-part")


def test_platform_patterns_do_not_cross_generations() -> None:
    assert not wikiimages.accept(_rec("Y", "[[PlayStation 3]]"), "Y", "psx")
    assert wikiimages.accept(_rec("Y", "[[PlayStation (console)|PlayStation]]"), "Y", "psx")
    assert not wikiimages.accept(_rec("Y", "[[Wii U]]"), "Y", "wii")
    assert not wikiimages.accept(_rec("Y", "[[Game Boy Color]]"), "Y", "gb")
    assert wikiimages.accept(_rec("Y", "[[Game Boy Color]]"), "Y", "gbc")
    assert not wikiimages.accept(_rec("Y", "[[Nintendo Switch 2]]"), "Y", "switch")


def test_candidate_queries_order_and_unsafe_titles() -> None:
    assert wikiimages.candidate_queries("Blades of Time") == ["Blades of Time (video game)", "Blades of Time"]
    assert wikiimages.candidate_queries("A|B") == []
    assert wikiimages.candidate_queries("") == []


def test_apply_uses_cache_only_and_sets_provenance(tmp_path: Path) -> None:
    import json

    cache = tmp_path / "wikipedia"
    cache.mkdir()
    rec = {"title": "Blades of Time", "infobox": True, "platforms": "[[PlayStation 3]]",
           "image": "https://upload.wikimedia.org/wikipedia/en/1/18/Blades_of_Time_Cover_Art.png",
           "file": "Blades_of_Time_Cover_Art.png", "qid": "Q1"}
    (cache / "gameimages.json").write_text(json.dumps({"Blades of Time (video game)": None, "Blades of Time": rec}))
    items = [{"external_id": "redump:ps3:AAAA", "title": "Blades of Time", "images": [], "custom_fields": {}}]
    counts = wikiimages.apply(items, tmp_path, use_network=False)
    assert counts == {"wikipedia": 1, "wikidata": 0}
    item = items[0]
    assert item["custom_fields"]["image_match"] == "wikipedia"
    assert item["images"][0]["type"] == "box_front"
    assert item["images"][0]["page_url"] == "https://en.wikipedia.org/wiki/File:Blades_of_Time_Cover_Art.png"
    assert any(s["url"] == "https://en.wikipedia.org/wiki/Blades_of_Time" for s in item["sources"])
