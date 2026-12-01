"""Syntactic validation of PriceCharting URLs (no network involved)."""

from __future__ import annotations

import pytest

from api.services.pricecharting_url import normalize_pricecharting_url
from core.exceptions import ValidationError

GOOD = "https://www.pricecharting.com/game/nintendo-64/zelda-ocarina-of-time"


class TestNormalizePricechartingUrl:
    def test_valid_game_url_is_kept(self) -> None:
        assert normalize_pricecharting_url(GOOD) == GOOD

    def test_bare_host_query_fragment_and_slash_are_normalized(self) -> None:
        raw = "  https://pricecharting.com/game/nintendo-64/zelda-ocarina-of-time/?q=1#x "
        assert normalize_pricecharting_url(raw) == GOOD

    def test_console_url_is_accepted(self) -> None:
        url = "https://www.pricecharting.com/console/nintendo-64/nintendo-64"
        assert normalize_pricecharting_url(url) == url

    @pytest.mark.parametrize("blank", [None, "", "   "])
    def test_blank_means_reset(self, blank: str | None) -> None:
        assert normalize_pricecharting_url(blank) is None

    @pytest.mark.parametrize(
        "bad",
        [
            "http://www.pricecharting.com/game/n64/zelda",
            "https://evil.com/game/n64/zelda",
            "https://www.pricecharting.com.evil.com/game/n64/zelda",
            "https://user:pw@www.pricecharting.com/game/n64/zelda",
            "https://www.pricecharting.com:8443/game/n64/zelda",
            "https://www.pricecharting.com/search-products?q=zelda",
            "https://www.pricecharting.com/game/zelda",
            "https://www.pricecharting.com/offers?seller=x",
            "javascript:alert(1)",
            "https://shop.pricecharting.com/game/n64/zelda",
            "not a url",
        ],
    )
    def test_invalid_urls_are_rejected(self, bad: str) -> None:
        with pytest.raises(ValidationError):
            normalize_pricecharting_url(bad)

    def test_too_long_url_is_rejected(self) -> None:
        with pytest.raises(ValidationError):
            normalize_pricecharting_url(GOOD + "a" * 2100)
