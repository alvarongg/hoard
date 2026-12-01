"""Scanned/typed code parsing for QR labels."""

import pytest

from api.services.label_service import build_url, parse_code
from core.exceptions import ValidationError

UID = "123e4567-e89b-12d3-a456-426614174000"


@pytest.mark.parametrize(
    ("code", "expected"),
    [
        (f"http://hoard.lan/i/{UID}", ("item", UID)),
        (f"https://x.y:8085/l/{UID}/", ("location", UID)),
        (f"/i/{UID}?x=1", ("item", UID)),
        (f"  {UID.upper()} ", ("item", UID)),
    ],
)
def test_parse_code_accepts_urls_and_bare_ids(code: str, expected: tuple[str, str]) -> None:
    assert parse_code(code) == expected


@pytest.mark.parametrize("code", ["", "hola", "http://x/z/" + UID, "/i/123"])
def test_parse_code_rejects_unknown_formats(code: str) -> None:
    with pytest.raises(ValidationError):
        parse_code(code)


def test_build_url_strips_trailing_slash() -> None:
    assert build_url("http://a/", "item", UID) == f"http://a/i/{UID}"
    assert build_url("", "location", UID) == f"/l/{UID}"
