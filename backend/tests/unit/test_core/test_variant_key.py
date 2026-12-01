"""Variant key: same product across regions/languages, distinct editions apart."""

from __future__ import annotations

import pytest

from core.variant_key import compute_variant_key, normalize_edition, normalize_title

PS2 = "PlayStation 2"


def key(title: str, variation: str | None = None, limited: bool = False, platform: str = PS2):
    return compute_variant_key(platform, title, variation, limited)


def test_same_game_na_eu_jp_share_key() -> None:
    assert key("Metal Gear Solid 3: Snake Eater") == key("Metal Gear Solid 3: Snake Eater")
    assert key("Dino Crisis", "Europe") == key("Dino Crisis", None)


@pytest.mark.parametrize("variation", ["En,Fr", "En,Ja,Fr,De,Es,It,Zh-Hant", "United Kingdom",
                                       "Made in USA", "Japan, Korea", "Pt-BR"])
def test_language_and_region_tokens_do_not_change_key(variation: str) -> None:
    assert key("Casper", variation) == key("Casper")


def test_region_suffix_in_title_is_ignored() -> None:
    assert key("Sydney 2000 (Japan)") == key("Sydney 2000 (USA) (En,Fr)") == key("Sydney 2000")


def test_accents_case_and_punctuation_are_folded() -> None:
    assert key("Pokémon: Red & Blue") == key("pokemon red and blue")


@pytest.mark.parametrize("variation", ["Rev 1", "Taikenban", "Limited Edition", "v1.01"])
def test_distinct_editions_are_not_grouped(variation: str) -> None:
    assert key("Gran Turismo 4", variation) != key("Gran Turismo 4")


def test_different_revisions_are_not_grouped() -> None:
    assert key("Tetris", "Rev 1") != key("Tetris", "Rev 2")


def test_edition_tag_kept_when_mixed_with_region() -> None:
    assert key("Tetris", "United Kingdom, Rev 1") == key("Tetris", "Rev 1")


def test_limited_flag_separates_groups() -> None:
    assert key("Zelda", limited=True) != key("Zelda")


def test_remake_with_different_title_is_not_grouped() -> None:
    assert key("Resident Evil") != key("Resident Evil 2")
    assert key("Metal Gear Solid 3: Snake Eater") != key("Metal Gear Solid 3: Subsistence")


def test_platform_separates_groups() -> None:
    assert key("Sonic", platform="Game Boy") != key("Sonic", platform="Game Boy Color")


def test_key_is_stable_and_fixed_length() -> None:
    assert key("Tetris") == key("Tetris") and len(key("Tetris")) == 40


def test_normalizers() -> None:
    assert normalize_title("Mario (USA)") == "mario"
    assert normalize_edition("En,Fr, Rev A") == "rev a"
    assert normalize_edition(None) == ""
