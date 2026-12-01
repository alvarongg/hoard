"""Minotauro/Tolkien book catalog: ISBN, merge/dedupe, work grouping, publisher filter (no network)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[4]))

from scripts.gen_catalog.books import catalog, collect, works  # noqa: E402

WORK = {"key": "/works/OL27482W", "title": "The Hobbit", "authors": ["J.R.R. Tolkien"]}


def _ol(olid: str, title: str, **kw) -> dict:
    rec = {
        "key": f"/books/{olid}",
        "title": title,
        "publishers": ["Minotauro"],
        "publish_date": "2002",
        "languages": [{"key": "/languages/spa"}],
        "_work": WORK,
    }
    rec.update(kw)
    return rec


# Recorded (trimmed) Open Library edition records.
HOBBIT_A = _ol("OL1M", "El Hobbit", isbn_13=["9788445073803"], number_of_pages=300,
               physical_format="Hardcover", publish_places=["Barcelona"], covers=[111])
HOBBIT_B = _ol("OL2M", "El hobbit", isbn_10=["844507380X"], covers=[-1])  # same book as ISBN-10 only
SILM_AR = _ol("OL3M", "El Silmarillion", isbn_13=["9789505470648"], publish_date="Jul 18, 2003",
              physical_format="Paperback", publish_places=["Buenos Aires"],
              _work={"key": "/works/OL27495W", "title": "The Silmarillion", "authors": ["J.R.R. Tolkien"]})


def test_isbn10_to_13_and_back() -> None:
    assert catalog.isbn10_to_13("844507380X") == "9788445073803"
    assert catalog.isbn13_to_10("9788445073803") == "844507380X"
    assert catalog.isbn10_to_13("123") is None


def test_normalize_isbn_rejects_bad_checksum() -> None:
    assert catalog.normalize_isbn("978-84-450-7380-3") == "9788445073803"
    assert catalog.normalize_isbn("9788445073804") is None
    assert catalog.normalize_isbn(None) is None


def test_country_prefers_isbn_group_then_place() -> None:
    assert catalog.country_from(None, "9789505470648") == "AR"
    assert catalog.country_from(["Barcelona"], None) == "ES"
    assert catalog.country_from(["Mexico"], None) == "MX"
    assert catalog.country_from(None, None) is None


def test_parse_date_year_and_full_date() -> None:
    assert catalog.parse_date("Oct 13, 2021") == (2021, "2021-10-13")
    assert catalog.parse_date("16/04/2025") == (2025, "2025-04-16")
    assert catalog.parse_date("1977/1980") == (1977, None)
    assert catalog.parse_date("July 1995") == (1995, None)
    assert catalog.parse_date("") == (None, None)


def test_tidy_title_inverts_article_and_strips_edition() -> None:
    assert catalog.tidy_title("Mundo de Tolkien, El") == "El Mundo de Tolkien"
    assert catalog.tidy_title("HOBBIT, EL") == "El Hobbit"
    assert catalog.tidy_title("Los hijos de Húrin - 1. edición.") == "Los hijos de Húrin"


def test_publisher_filter() -> None:
    assert collect.is_minotauro({"publishers": ["Ediciones Minotauro"]})
    assert collect.is_minotauro({"publishers": ["Planeta DeAgostini", "MINOTAURO"]})
    assert not collect.is_minotauro({"publishers": ["HarperCollins"]})
    assert not collect.is_minotauro({})


def test_merge_by_isbn13_including_isbn10_only_duplicate() -> None:
    eds = [catalog.from_openlibrary(HOBBIT_A), catalog.from_openlibrary(HOBBIT_B)]
    assert eds[1]["isbn13"] == "9788445073803"
    merged = catalog.merge_editions(eds)
    assert len(merged) == 1
    m = merged[0]
    assert m["ol_ids"] == ["OL1M", "OL2M"]  # richest record first, sources unioned
    assert m["covers"] == [111]  # negative cover ids dropped
    assert m["pages"] == 300


def test_merge_without_isbn_uses_title_year_format() -> None:
    a = catalog.from_openlibrary(_ol("OL4M", "El Hobbit", physical_format="Hardcover"))
    b = catalog.from_openlibrary(_ol("OL5M", "El hobbit", physical_format="hardcover"))
    c = catalog.from_openlibrary(_ol("OL6M", "El Hobbit", physical_format="Paperback"))
    assert len(catalog.merge_editions([a, b, c])) == 2


def test_relevance_drops_other_languages_epub_and_unrelated() -> None:
    eng = catalog.from_openlibrary(_ol("OL7M", "The Hobbit", languages=[{"key": "/languages/ita"}]))
    epub = catalog.from_openlibrary(_ol("OL8M", "El Retorno del Rey", physical_format="Epub"))
    other = catalog.from_openlibrary(_ol("OL9M", "Interiors", _work={"key": "/works/X", "authors": ["W. Allen"]}))
    ok = catalog.from_openlibrary(HOBBIT_A)
    assert [catalog.is_relevant(e) for e in (eng, epub, other, ok)] == [False, False, False, True]


def test_work_grouping_volumes_sets_and_companions() -> None:
    assert works.classify("La Comunidad del Anillo") == "lotr-fellowship"
    assert works.classify("El Señor de los Anillos nº 02/03 Las Dos Torres") == "lotr-two-towers"
    assert works.classify("El Señor de los Anillos", "III. El retorno del rey") == "lotr-return-of-the-king"
    assert works.classify("El Señor de los Anillos", "Apéndices") == "lotr-appendices"
    assert works.classify("Estuche El Senor De Los Anillos") == "lotr"
    assert works.classify("El Hobbit. Ilustrado por Jemima Catlin") == "hobbit"
    assert works.classify("El arte de El Hobbit de J. R. R. Tolkien") == "hobbit-art"
    assert works.classify("Historia de la Tierra Media 2", "El libro de los cuentos perdidos 2") == "home-compilation-2"
    assert works.classify("Algo sin relación") is None
    assert works.group_uuid("hobbit") == works.group_uuid("hobbit")
    assert works.group_uuid("hobbit") != works.group_uuid("silmarillion")


def test_film_companion_split_off_tolkien_volume() -> None:
    ed = catalog.from_openlibrary(_ol(
        "OL10M", "Señor de Los Anillos, El. Las DOS Torres", isbn_13=["9788445074169"],
        _work={"key": "/works/Y", "title": "x", "authors": ["David Brawn"]}))
    assert catalog.work_id_for(ed) == "lotr-two-towers-film-companion"


def test_build_items_shape_and_grouping() -> None:
    items = catalog.build_items([HOBBIT_A, HOBBIT_B, SILM_AR, _ol("OL11M", "El Hobbit", isbn_13=["9789505470075"],
                                                                  publish_places=["Buenos Aires, Argentina"])])
    assert len(items) == 3
    by_isbn = {i["custom_fields"]["isbn"]: i for i in items}
    hobbit = by_isbn["9788445073803"]
    assert hobbit["external_id"] == "isbn:9788445073803"
    assert hobbit["country"] == "ES" and hobbit["language"] == "es" and hobbit["publisher"] == "Minotauro"
    assert hobbit["release_year"] == 2002
    assert hobbit["images"][0] == {
        "url": "https://covers.openlibrary.org/b/id/111-L.jpg", "type": "box_front",
        "source": "Open Library Covers", "page_url": "https://openlibrary.org/books/OL1M"}
    assert hobbit["cover_image_url"] == hobbit["images"][0]["url"]
    assert {"name": "Open Library", "url": "https://openlibrary.org/books/OL1M", "kind": "data"} in hobbit["sources"]
    assert hobbit["custom_fields"]["format"] == "tapa dura"
    silm = by_isbn["9789505470648"]
    assert silm["country"] == "AR" and silm["release_date"] == "2003-07-18" and silm["images"] == []
    other_hobbit = by_isbn["9789505470075"]
    assert other_hobbit["related_items_group"] == hobbit["related_items_group"]
    assert silm["related_items_group"] != hobbit["related_items_group"]


def test_google_volume_merges_and_requires_minotauro() -> None:
    vol = {"id": "abc", "volumeInfo": {
        "title": "El Hobbit", "publisher": "Minotauro", "publishedDate": "2002", "pageCount": 310,
        "industryIdentifiers": [{"type": "ISBN_13", "identifier": "9788445073803"}],
        "imageLinks": {"thumbnail": "http://books.google.com/x?id=abc&zoom=1&edge=curl"}}}
    gb = catalog.from_google(vol)
    assert gb and gb["gb_thumbs"] == ["https://books.google.com/x?id=abc&zoom=1"]
    vol["volumeInfo"]["publisher"] = "Otra"
    assert catalog.from_google(vol) is None
    merged = catalog.merge_editions([catalog.from_openlibrary(HOBBIT_B), gb or {}])
    assert len(merged) == 1 and merged[0]["pages"] == 310


def test_envelope_contract() -> None:
    env = catalog.envelope([])
    cat = env["catalog"]
    assert cat["kind"] == "book" and cat["brand"] == "Minotauro" and cat["media"] is None
    assert cat["target_sub_category"] == {"category": "Libros", "sub_category": "Minotauro"}
    assert [c["key"] for c in cat["components"]] == ["book", "dust_jacket", "slipcase", "obi", "extras"]
    assert sum(c["role"] == "primary" for c in cat["components"]) == 1
