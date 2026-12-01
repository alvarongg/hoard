"""Accent folding, typo correction and highlighting helpers."""

from __future__ import annotations

from core.text_search import (
    build_search_text,
    correct_tokens,
    fold,
    highlight_ranges,
    normalize,
    tokenize,
    vocabulary,
)


class TestFold:
    def test_fold_strips_accents_and_keeps_length(self) -> None:
        assert fold("Pokémon Ñandú!") == "pokemon nandu "
        assert len(fold("Pokémon Ñandú!")) == len("Pokémon Ñandú!")

    def test_normalize_collapses_punctuation_and_spaces(self) -> None:
        assert normalize("  Zelda:  A Link-to the Past ") == "zelda a link to the past"

    def test_build_search_text_joins_lists_and_skips_none(self) -> None:
        assert build_search_text("Rockman", None, ["Mega Man", "Rock-Man"]) == "rockman mega man rock man"

    def test_tokenize_limits_token_count(self) -> None:
        assert len(tokenize("a b c d e f g h")) == 6


class TestFuzzy:
    def test_correct_tokens_maps_typo_to_close_word(self) -> None:
        words = vocabulary(["The Legend of Zelda", "Super Metroid"])
        assert correct_tokens(["zelad"], words)["zelad"] == ["zelda"]

    def test_correct_tokens_keeps_known_and_short_tokens(self) -> None:
        words = vocabulary(["Zelda"])
        assert correct_tokens(["zelda", "zz"], words) == {"zelda": ["zelda"], "zz": ["zz"]}

    def test_correct_tokens_without_close_match_keeps_token(self) -> None:
        assert correct_tokens(["qwertyui"], ["zelda"]) == {"qwertyui": ["qwertyui"]}


class TestHighlight:
    def test_highlight_is_accent_insensitive_on_original_offsets(self) -> None:
        assert highlight_ranges("Pokémon Red", ["pokemon"]) == [[0, 7]]

    def test_highlight_merges_overlaps_and_finds_repeats(self) -> None:
        assert highlight_ranges("aa aa", ["aa", "a"]) == [[0, 2], [3, 5]]

    def test_highlight_empty_inputs(self) -> None:
        assert highlight_ranges(None, ["x"]) == []
        assert highlight_ranges("abc", []) == []
