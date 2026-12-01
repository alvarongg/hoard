"""Stock text detection: statuses, quantities and the reason, per language and store."""

from __future__ import annotations

import pytest

from api.services.stock_parse import (
    STATUS_IN_STOCK,
    STATUS_LAST_ONE,
    STATUS_LOW,
    STATUS_OUT,
    STATUS_PREORDER,
    STATUS_UNKNOWN,
    read_stock,
    read_text,
)

# (text, status, quantity) -- phrases seen on shop pages (anonymised, no PII).
PHRASES = [
    ("last one", STATUS_LAST_ONE, 1),
    ("Last item in stock!", STATUS_LAST_ONE, 1),
    ("Only one left", STATUS_LAST_ONE, 1),
    ("Only 1 left in stock - order soon.", STATUS_LAST_ONE, 1),
    ("Only 3 left in stock (more on the way).", STATUS_LOW, 3),
    ("Hurry! Just 2 remaining", STATUS_LOW, 2),
    ("In stock (5)", STATUS_LOW, 5),
    ("In stock: 12", STATUS_IN_STOCK, 12),
    ("12 units in stock", STATUS_IN_STOCK, 12),
    ("Stock: 0", STATUS_OUT, 0),
    ("Low stock", STATUS_LOW, None),
    ("Limited stock", STATUS_LOW, None),
    ("Out of stock", STATUS_OUT, None),
    ("Sold out", STATUS_OUT, None),
    ("Currently unavailable.", STATUS_OUT, None),
    ("Not available", STATUS_OUT, None),
    ("Pre-order now", STATUS_PREORDER, None),
    ("Preorder - ships Dec 12", STATUS_PREORDER, None),
    ("Available", STATUS_IN_STOCK, None),
    ("In stock", STATUS_IN_STOCK, None),
    # es
    ("Solo queda 1", STATUS_LAST_ONE, 1),
    ("¡Última unidad!", STATUS_LAST_ONE, 1),
    ("Últimas unidades", STATUS_LOW, None),
    ("Quedan 2", STATUS_LOW, 2),
    ("Solo quedan 4 unidades", STATUS_LOW, 4),
    ("Agotado", STATUS_OUT, None),
    ("Sin stock", STATUS_OUT, None),
    ("No disponible", STATUS_OUT, None),
    ("Disponible", STATUS_IN_STOCK, None),
    ("En stock", STATUS_IN_STOCK, None),
    ("Preventa", STATUS_PREORDER, None),
    ("U ltimo", STATUS_LAST_ONE, 1),
    # pt
    ("Última unidade", STATUS_LAST_ONE, 1),
    ("Restam 3 unidades", STATUS_LOW, 3),
    ("Esgotado", STATUS_OUT, None),
    ("Disponível", STATUS_IN_STOCK, None),
    ("Pré-venda", STATUS_PREORDER, None),
    # fr
    ("Dernier exemplaire", STATUS_LAST_ONE, 1),
    ("Plus que 2 en stock", STATUS_LOW, 2),
    ("Il n'en reste que 3", STATUS_LOW, 3),
    ("Épuisé", STATUS_OUT, None),
    ("Rupture de stock", STATUS_OUT, None),
    ("En stock", STATUS_IN_STOCK, None),
    ("Précommande", STATUS_PREORDER, None),
    # de
    ("Nur noch 2 auf Lager", STATUS_LOW, 2),
    ("Nur noch ein Stück auf Lager", STATUS_LAST_ONE, 1),
    ("Ausverkauft", STATUS_OUT, None),
    ("Nicht lieferbar", STATUS_OUT, None),
    ("Auf Lager", STATUS_IN_STOCK, None),
    ("Vorbestellung möglich", STATUS_PREORDER, None),
    # it
    ("Ultima disponibile", STATUS_LAST_ONE, 1),
    ("Ultimo pezzo", STATUS_LAST_ONE, 1),
    ("Solo 2 disponibili", STATUS_LOW, 2),
    ("Esaurito", STATUS_OUT, None),
    ("Disponibile", STATUS_IN_STOCK, None),
    ("Prevendita", STATUS_PREORDER, None),
    # ja
    ("在庫あり", STATUS_IN_STOCK, None),
    ("売り切れ", STATUS_OUT, None),
    ("残り1点", STATUS_LAST_ONE, 1),
    ("残り3点", STATUS_LOW, 3),
    ("予約受付中", STATUS_PREORDER, None),
]


@pytest.mark.parametrize(("text", "status", "quantity"), PHRASES)
def test_read_text_phrases_returns_status_and_quantity(text, status, quantity) -> None:
    got = read_text(text)
    assert (got.status, got.quantity) == (status, quantity)
    assert got.reason


@pytest.mark.parametrize("text", [None, "", "   ", "Envío gratis", "Free shipping over $50"])
def test_read_text_without_stock_words_returns_unknown(text) -> None:
    assert read_text(text).status == STATUS_UNKNOWN


def test_read_text_available_does_not_match_inside_unavailable() -> None:
    assert read_text("Unavailable").status == STATUS_OUT
    assert read_text("Item not available").status == STATUS_OUT


def test_in_stock_flag_is_tristate() -> None:
    assert read_text("only 2 left").in_stock is True
    assert read_text("sold out").in_stock is False
    assert read_text("pre-order").in_stock is None
    assert read_text("hello").in_stock is None


# --- store-like snippets: tagged segments sent by the extension ---------------------


def test_read_stock_json_ld_in_stock_with_page_text_low_prefers_low() -> None:
    got = read_stock("ld=In stock | text=Only 2 left in stock")
    assert (got.status, got.quantity, got.source) == (STATUS_LOW, 2, "text")
    assert got.reason == "only 2 left in stock"


def test_read_stock_sold_out_text_beats_json_ld_in_stock() -> None:
    assert read_stock("ld=In stock | text=Sold out").status == STATUS_OUT


def test_read_stock_inventory_level_number_gives_quantity() -> None:
    got = read_stock("inv=7")
    assert (got.status, got.quantity, got.source) == (STATUS_IN_STOCK, 7, "inv")


def test_read_stock_data_attribute_low_number_is_low() -> None:
    got = read_stock("attr=3")
    assert (got.status, got.quantity) == (STATUS_LOW, 3)


def test_read_stock_picked_selector_wins_over_other_segments() -> None:
    got = read_stock("text=Sold out related | sel=Quedan 2 | ld=OutOfStock")
    assert (got.status, got.quantity, got.source) == (STATUS_LOW, 2, "sel")


def test_read_stock_untagged_segment_is_supported() -> None:
    assert read_stock("In stock | Only 1 left").status == STATUS_LAST_ONE


def test_read_stock_empty_returns_unknown() -> None:
    assert read_stock(None).status == STATUS_UNKNOWN
    assert read_stock("  ").status == STATUS_UNKNOWN


def test_read_stock_custom_regex_with_quantity_group() -> None:
    pattern = {"regex": r"Restan (?P<qty>\d+) pzs", "group": "qty"}
    got = read_stock("text=Restan 2 pzs. Compra ya", pattern)
    assert (got.status, got.quantity, got.source) == (STATUS_LOW, 2, "custom")


def test_read_stock_custom_regex_with_declared_status() -> None:
    pattern = {"regex": r"agotamos", "status": STATUS_OUT}
    assert read_stock("text=Nos agotamos hoy", pattern).status == STATUS_OUT


def test_read_stock_custom_regex_invalid_is_ignored() -> None:
    assert read_stock("text=Sold out", {"regex": "(unclosed"}).status == STATUS_OUT


def test_read_stock_custom_regex_missing_group_does_not_raise() -> None:
    got = read_stock("text=ok 5", {"regex": r"ok \d", "group": "nope"})
    assert got.status == STATUS_IN_STOCK and got.quantity is None
