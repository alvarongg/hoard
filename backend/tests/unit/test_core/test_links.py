"""Syntactic URL classification (provider, YouTube id, suggested kind)."""

from __future__ import annotations

import pytest

from core.exceptions import ValidationError
from core.links import MAX_URL_LENGTH, classify_url

VID = "dQw4w9WgXcQ"


@pytest.mark.parametrize(
    "url",
    [
        f"https://www.youtube.com/watch?v={VID}",
        f"https://youtube.com/watch?v={VID}&t=42s&list=PL1",
        f"https://m.youtube.com/watch?feature=share&v={VID}",
        f"https://youtu.be/{VID}",
        f"https://youtu.be/{VID}?si=abc",
        f"https://www.youtube.com/shorts/{VID}",
        f"https://www.youtube.com/embed/{VID}",
        f"http://www.youtube-nocookie.com/embed/{VID}",
    ],
)
def test_classify_youtube_urls_extracts_video_id(url: str) -> None:
    info = classify_url(url)
    assert (info.provider, info.video_id, info.suggested_kind) == ("youtube", VID, "video")


def test_classify_youtube_channel_has_no_video_id() -> None:
    info = classify_url("https://www.youtube.com/@canal")
    assert info.provider == "youtube" and info.video_id is None


def test_classify_music_youtube_is_a_normal_link() -> None:
    assert classify_url(f"https://music.youtube.com/watch?v={VID}").provider == "web"


def test_classify_vimeo_is_video_without_embed_id() -> None:
    info = classify_url("https://vimeo.com/12345")
    assert (info.provider, info.video_id, info.suggested_kind) == ("vimeo", None, "video")


@pytest.mark.parametrize(
    "url",
    [
        "https://www.amazon.com/dp/B000",
        "https://articulo.mercadolibre.com.ar/MLA-1",
        "https://www.ebay.es/itm/1",
        "https://es.aliexpress.com/item/1.html",
    ],
)
def test_classify_store_domains_suggest_purchase(url: str) -> None:
    assert classify_url(url).suggested_kind == "purchase"


@pytest.mark.parametrize(
    ("url", "kind"),
    [
        ("https://example.com/files/nes.pdf", "manual"),
        ("https://example.com/manuals/nes", "manual"),
        ("https://example.com/nes/schematic-v2", "diagram"),
        ("https://example.com/esquema-nes", "diagram"),
        ("https://example.com/blog", "other"),
    ],
)
def test_classify_path_hints_suggest_kind(url: str, kind: str) -> None:
    info = classify_url(url)
    assert (info.provider, info.suggested_kind) == ("web", kind)


@pytest.mark.parametrize(
    "url",
    [
        "", "   ", "javascript:alert(1)", "data:text/html,hi", "ftp://x.com/a",
        "https://", "not a url", "https://user:pw@example.com/", "https://x.com:99999/",
        "https://example.com/" + "a" * MAX_URL_LENGTH,
    ],
)
def test_classify_rejects_invalid_or_dangerous_urls(url: str) -> None:
    with pytest.raises(ValidationError):
        classify_url(url)
