"""Name comparison between a catalog item and the page the extension read."""

from api.services.pricecharting_service import name_mismatch


def test_same_title_with_platform_suffix_matches() -> None:
    assert name_mismatch("Zelda: Ocarina of Time", "Zelda Ocarina of Time\nNintendo 64") is False


def test_different_product_is_flagged() -> None:
    assert name_mismatch("Tetris", "Super Mario Bros 3") is True


def test_accents_are_ignored() -> None:
    assert name_mismatch("Pokémon Rojo", "Pokemon Rojo") is False


def test_unknown_page_name_is_not_flagged() -> None:
    assert name_mismatch("Tetris", None) is False
