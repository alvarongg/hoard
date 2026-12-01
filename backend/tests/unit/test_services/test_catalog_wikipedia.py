"""Wikipedia list-table parser tests with recorded wikitext fixtures (no network)."""

from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog import platforms, wikipedia  # noqa: E402

TODAY = dt.date(2026, 11, 30)

WIIU = """{|class="wikitable sortable" id="softwarelist"
|-
!scope=col rowspan="2"|Title
!scope=col rowspan="2"|Developer(s)
!scope=col rowspan="2"|Publisher(s)
!scope=colgroup colspan="4"|Release date
|-
!scope=col |Japan
!scope=col |North America
!scope=col |Australasia
!scope=col |Europe
|-
!scope=row |''[[007 Legends]]'' {{dagger}}
|[[Eurocom]]
|[[Activision]]
| {{Unreleased}} || {{Dts|2012|12|11}} || {{Unreleased}} || {{Dts|2012|12|07}}
|
|-
!scope=row |''[[1001 Spikes]]''
|{{hlist|8bits Fanatics|[[Nicalis]]}}
|Nicalis
| {{Dts|2015|11|25}} || {{Dts|2014|06|03}} || {{Unreleased}} || {{Dts|2015|10|01}}
|<ref>x</ref>
|-
!scope=row |''Zumba'' {{dagger}}
|[[Zoë Mode]]
|{{vgr|WW|[[Majesco]]|JP|[[Hamster Corporation]]}}
| {{Dts|2014|10|23}} || {{Dts|2013|11|05}} || {{Dts|2013|11|22}} || {{Dts|2013|11|22}}
|
|}
"""

SWITCH = """{| class="wikitable plainrowheaders sortable" id="softwarelist"
|-
! scope="col"| Title
! scope="col"| Developer(s)
! scope="col"| Publisher(s)
! scope="col"| Release date
! scope="col"| Options
! scope="col"| Ref.
|-
!scope="row"|''[[Super Mario Odyssey]]''
|[[Nintendo EPD]]
|[[Nintendo]]
|October 27, 2017
|
|-
!scope="row"|''0 Degrees''
|EastAsiaSoft
|EastAsiaSoft
|May 19, 2021
|<span style="background:#dff; font-size:10px;">&nbsp;D&nbsp;</span>
|<ref>x</ref>
|-
!scope="row"|''Future Game''
|Dev
|Pub
|March 1, 2027
|
|}
"""

SWITCH2 = """{| class="wikitable sortable" id="softwarelist"
|-
! Title
! Developer(s)
! Publisher(s)
! Release date
! Ref
|-
| ''[[Mario Kart World]]''
| [[Nintendo EPD]]
| [[Nintendo]]
| June 5, 2025
|
|-
| ''Maybe Later''
| Dev
| Pub
| {{TBA}}
|
|}
"""

NEOGEO = """{| class="wikitable sortable" id="softwarelist"
|-
! rowspan="2" | Title
! rowspan="2" | Developer(s)
! rowspan="2" | Publisher(s)
! colspan="3" | Release date(s)
|-
! MVS
! AES
! CD
|-
! style="text-align: left;"| ''[[3 Count Bout]]''
| [[SNK]]
| SNK
| {{dts|1993|03|25}}||{{dts|1993|04|23}}||{{dts|1995|04|21}}
|-
! style="text-align: left;"| ''CD Only''
| ADK
| ADK
| {{Unreleased}}||{{Unreleased}}||{{dts|1995|11|10}}
|-
! style="text-align: left;"| ''Bang Bead''
| Visco
| SNK, Visco
| 2000||{{Unreleased}}||{{Unreleased}}
|}
"""


def _cfg(cid: str) -> dict:
    return platforms.PLATFORMS[cid]


def test_clean_text_and_dates() -> None:
    assert wikipedia.clean_text("''[[A Game|The Game]]'' {{dagger}}<ref>r</ref>") == "The Game"
    assert wikipedia.clean_text("{{hlist|A|[[B]]}}") == "A, B"
    assert wikipedia.clean_text("Foo<sup>NA</sup><br />Bar") == "Foo / Bar"
    assert wikipedia.parse_date("2012-12-07") == ("2012-12-07", 2012)
    assert wikipedia.parse_date("March 3, 2017") == ("2017-03-03", 2017)
    assert wikipedia.parse_date("2000") == (None, 2000)
    assert wikipedia.parse_date("TBA") == (None, None)


def test_wiiu_only_physical_with_regional_dates() -> None:
    report: list[str] = []
    items = wikipedia.rows_wiiu(WIIU, _cfg("wiiu"), TODAY, report)
    assert [i["title"] for i in items] == ["007 Legends", "Zumba"]
    first = items[0]
    assert first["region"] == "NA/PAL"
    assert first["release_date"] == "2012-12-07"
    assert first["release_year"] == 2012
    assert first["custom_fields"]["release_dates"] == {"NA": "2012-12-11", "EU": "2012-12-07"}
    assert first["developer"] == "Eurocom"
    assert items[1]["publisher"] == "Majesco, Hamster Corporation"
    assert items[1]["region"] == "JP/NA/PAL"
    assert first["external_id"].startswith("wikipedia:wiiu:")


def test_switch_skips_digital_and_future_rows() -> None:
    report: list[str] = []
    items = wikipedia.rows_switch(SWITCH, _cfg("switch"), TODAY, report)
    assert [i["title"] for i in items] == ["Super Mario Odyssey"]
    assert any("skipped 1 digital-only" in line for line in report)
    assert any("Future Game" in line for line in report)


def test_switch2_has_no_game_key_card_flag_when_page_does_not_mark_it() -> None:
    report: list[str] = []
    items = wikipedia.rows_switch2(SWITCH2, _cfg("switch2"), TODAY, report)
    assert [i["title"] for i in items] == ["Mario Kart World"]
    assert "game_key_card" not in items[0]["custom_fields"]
    assert items[0]["release_date"] == "2025-06-05"


def test_neogeo_keeps_cartridge_releases_only() -> None:
    items = wikipedia.rows_neogeo(NEOGEO, _cfg("neogeo"), TODAY, [])
    assert [i["title"] for i in items] == ["3 Count Bout", "Bang Bead"]
    assert items[0]["custom_fields"]["aes_release"] == "1993-04-23"
    assert items[1]["release_date"] is None
    assert items[1]["release_year"] == 2000


def test_image_link_must_be_the_games_own_article() -> None:
    assert wikipedia.link_ok_for_image("Super Mario Odyssey", "Super Mario Odyssey")
    assert wikipedia.link_ok_for_image("007 First Light", "007 First Light - Deluxe Edition")
    assert not wikipedia.link_ok_for_image("Those Games", "Yeah! You Want Those Games")
    assert not wikipedia.link_ok_for_image("Chibi Maruko-chan#Video games", "Chibi Maruko-chan")


def test_unique_external_ids_for_duplicate_titles() -> None:
    text = SWITCH.replace("0 Degrees", "Super Mario Odyssey").replace(
        "&nbsp;D&nbsp;", "&nbsp;x&nbsp;")
    items = wikipedia.rows_switch(text, _cfg("switch"), TODAY, [])
    assert len({i["external_id"] for i in items}) == len(items) == 2
