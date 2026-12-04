"""Tests for core.text_clean (residual wiki/HTML markup in titles)."""

import pytest

from core.text_clean import clean_optional_title, clean_title


class TestCleanTitle:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("The Legend of Zelda: Ocarina of Time]]", "The Legend of Zelda: Ocarina of Time"),
            ("The Legend of Zelda: Link's Awakening]]", "The Legend of Zelda: Link's Awakening"),
            ("Diablo IV: Age of Hatred Collection]]", "Diablo IV: Age of Hatred Collection"),
            ("[[Broken Title", "Broken Title"),
            ("Foo }} bar {{", "Foo bar"),
            ("Eaxus Nintendo 64  Controller", "Eaxus Nintendo 64 Controller"),
            ("Tom &amp; Jerry", "Tom & Jerry"),
            ("Foo<sup>1</sup> Bar", "Foo1 Bar"),
            ("  padded\xa0title ", "padded title"),
        ],
    )
    def test_clean_title_with_residual_markup_returns_clean_text(self, raw: str, expected: str):
        assert clean_title(raw) == expected

    @pytest.mark.parametrize(
        "legit",
        [
            "Final Fantasy VII [Disc 1]",
            "Game Genie [NA]",
            "Zelda: A Link to the Past (Remastered)",
            "[[Linked]] Title",
            "Spider-Man: Miles Morales - Ultimate Edition",
            "Fish & Chips",
        ],
    )
    def test_clean_title_with_legitimate_text_returns_it_unchanged(self, legit: str):
        assert clean_title(legit) == legit

    def test_clean_title_is_idempotent(self):
        once = clean_title("The Bridge]]")
        assert clean_title(once) == once

    def test_clean_optional_title_with_none_returns_none(self):
        assert clean_optional_title(None) is None
        assert clean_optional_title("A]]") == "A"


class TestSchemasApplyCleaning:
    def test_catalog_item_create_cleans_title(self):
        from api.schemas.catalog import CatalogItemCreate

        item = CatalogItemCreate(catalog_id="76ffc02c-283e-4edd-be42-bb134d2f3ae6", title="The Bridge]]")
        assert item.title == "The Bridge"

    def test_catalog_item_update_cleans_title_and_keeps_none(self):
        from api.schemas.catalog import CatalogItemUpdate

        assert CatalogItemUpdate(title="The Room]]").title == "The Room"
        assert CatalogItemUpdate().title is None

    def test_import_payload_cleans_title(self):
        from api.schemas.catalog_import import CatalogItemPayload

        assert CatalogItemPayload(title="The Fall]]").title == "The Fall"
