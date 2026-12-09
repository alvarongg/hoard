# ruff: noqa: E501
"""Stock detection from the text a shop page shows (es/en/pt/fr/de/it/ja basics).

The extension sends ``stock_text`` as segments joined with `` | `` and tagged by where
they came from (``sel=`` picked element, ``ld=`` JSON-LD, ``inv=`` inventoryLevel,
``meta=`` og/product availability, ``attr=`` data-* attribute, ``text=`` page phrase,
``dom=`` buy-button state). This module turns them into a status, a quantity when the
text gives one and the reason (what text decided it).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Final

STATUS_IN_STOCK: Final = "in_stock"
STATUS_LOW: Final = "low"
STATUS_LAST_ONE: Final = "last_one"
STATUS_OUT: Final = "out_of_stock"
STATUS_PREORDER: Final = "preorder"
STATUS_UNKNOWN: Final = "unknown"
STOCK_STATUSES: Final = (
    STATUS_IN_STOCK, STATUS_LOW, STATUS_LAST_ONE, STATUS_OUT, STATUS_PREORDER, STATUS_UNKNOWN,
)
AVAILABLE_STATUSES: Final = frozenset({STATUS_IN_STOCK, STATUS_LOW, STATUS_LAST_ONE})
LOW_STOCK_THRESHOLD: Final = 5
SOURCE_TAGS: Final = ("sel", "ld", "inv", "meta", "attr", "text", "dom")
MAX_TEXT: Final = 400
MAX_CUSTOM_REGEX: Final = 200
# Higher wins when several segments disagree (a scarce/sold-out signal beats a generic one).
_RANK: Final = {
    STATUS_LAST_ONE: 5, STATUS_LOW: 4, STATUS_OUT: 3, STATUS_PREORDER: 2,
    STATUS_IN_STOCK: 1, STATUS_UNKNOWN: 0,
}
_TAG = re.compile(r"^(" + "|".join(SOURCE_TAGS) + r")=", re.I)
_FLAGS = re.I

_NUM = r"(\d{1,6})"
_ONE = r"(?:1|one|un|uno|una|ein|eine|einer|um|uma)"

_OUT = re.compile(
    r"\bout[ -]of[ -]stock|\bsold[ -]?out|\bno stock\b|\bnot (?:currently )?available|"
    r"\b(?:currently |temporarily )?unavailable|\boos\b|\bdiscontinued|\boutofstock|"
    r"\bagotad[oa]s?|\bsin (?:stock|existencias|unidades)|\bno disponible|\bno hay (?:stock|unidades)|"
    r"\bsin disponibilidad|\bfuera de stock|"
    r"\besgotad[oa]s?|\bindisponivel|\bsem estoque|\bnao disponivel|"
    r"\bepuise|\brupture de stock|\bnon disponible|\bindisponible|\bhors stock|"
    r"\bausverkauft|\bnicht (?:mehr )?(?:verfugbar|lieferbar|auf lager)|\bvergriffen|"
    r"\besaurit[oa]|\bnon disponibile|\bnon (?:e )?disponibile|\bfuori stock|"
    r"在庫なし|在庫切れ|売り切れ|売切れ|品切れ|完売|入荷待ち|sold-out",
    _FLAGS,
)
_QTY_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, _FLAGS)
    for p in (
        rf"\b(?:only|just)\s+{_NUM}\s+(?:items?\s+|units?\s+|pieces?\s+|copies\s+)?"
        r"(?:left|remaining|remain|in stock|available)",
        rf"\b{_NUM}\s+(?:items?\s+|units?\s+|pieces?\s+|copies\s+)?(?:left|remaining)\b",
        rf"\bsolo\s+(?:nos\s+|me\s+|te\s+)?(?:quedan?|hay|disponibles?)\s+{_NUM}",
        rf"\b(?:quedan?|restan|quedan solo)\s+{_NUM}",
        rf"\bsolo\s+{_NUM}\s+(?:unidades?|disponibles?|en stock)",
        rf"\bultimas?\s+{_NUM}\s+unidades?",
        rf"\b(?:restam|resta)\s+{_NUM}\b|\b(?:apenas|somente)\s+{_NUM}\s+(?:unidades?|em estoque|disponiveis)",
        rf"\bplus que\s+{_NUM}|\bil (?:n'en )?reste\s+(?:que\s+|plus que\s+)?{_NUM}|"
        rf"\bseulement\s+{_NUM}",
        rf"\bnur noch\s+{_NUM}|\bnoch\s+{_NUM}\s+(?:stuck|auf lager|verfugbar)|"
        rf"\bnur\s+{_NUM}\s+(?:stuck\s+)?(?:auf lager|verfugbar|ubrig)",
        rf"\bsolo\s+{_NUM}\s+(?:disponibil\w+|rimast\w+|pezz\w+)|\bne restano\s+{_NUM}|"
        rf"\brimast[oie]\s+{_NUM}|\bultim[oie]\s+{_NUM}\b|\bsolo\s+{_NUM}\s+(?:in )?(?:stock|magazzino)",
        rf"残り\s*{_NUM}\s*点?|{_NUM}\s*点のみ|在庫\s*{_NUM}\s*点?|残りわずか\s*{_NUM}",
        rf"\bin stock\s*[(:\-]\s*{_NUM}|\bin stock\s*\(?x\s*{_NUM}",
        rf"\b(?:stock|inventory|inventario|existencias|stock disponible|disponibilidad|"
        rf"estoque|qty|quantity|cantidad)\s*[:=(]\s*{_NUM}",
        rf"\b{_NUM}\s+(?:units?|unidades?|unites?|stuck|pcs|pieces?|pezzi|piezas?)\s+"
        r"(?:in stock|en stock|disponibles?|available|auf lager|disponibili|em estoque|"
        r"en magasin|restantes?)",
        rf"\b{_NUM}\s+(?:in stock|en stock|auf lager|disponibili|em estoque)\b",
    )
)
_LAST_ONE = re.compile(
    r"\blast (?:one|item|unit|piece|copy|chance)\b|\bone (?:left|remaining)\b|"
    r"\bonly one\b|\bonly 1\b|\b1 (?:left|remaining|item left)\b|"
    r"\bsolo (?:queda|hay|nos queda) (?:uno|una|un|1)\b|\bqueda (?:solo |solamente )?(?:uno|una|un|1)\b|"
    r"\bultim[oa] (?:unidad|ejemplar|pieza|disponible|copia|unit|unidade|peca|pezzo|esemplare)\b|"
    r"\bultima (?:disponibile|unidade)\b|\bultimo (?:disponibile|pezzo|esemplare)\b|"
    r"\bultim[oa]!?\s*$|\bultimo ?disponible\b|"
    r"\brestam apenas (?:1|uma|um)\b|\bapenas (?:1|uma|um)\b|\bsomente (?:1|uma|um)\b|"
    r"\bdernier(?:e)? (?:exemplaire|article|piece|unite)\b|\bplus qu'?un\b|"
    r"\bil n'en reste qu'?un\b|\bil ne reste qu'?un\b|"
    r"\bnur noch (?:ein|eine|einer|eines|1)\b|\bletzte[rns]? (?:exemplar|artikel|stuck)\b|"
    r"\bnoch (?:1|ein) (?:stuck|exemplar)\b|\bnur (?:ein|1) (?:stuck|exemplar)\b|"
    r"\bultimo pezzo\b|\bultima copia\b|\bne resta (?:solo )?(?:uno|una|1)\b|"
    r"最後の1点|最後の一点|ラスト1点|残り1点|残り一点|在庫1点",
    _FLAGS,
)
_LOW = re.compile(
    r"\bfew (?:left|remaining|units)\b|\blow stock\b|\blimited (?:stock|quantity|availability|units)\b|"
    r"\blimitedavailability\b|\bselling fast\b|\balmost gone\b|\blast units\b|\blast few\b|"
    r"\bpocas unidades\b|\bultimas unidades\b|\bpoco stock\b|\bstock limitado\b|\bquedan pocos?\b|"
    r"\bultimas pecas\b|\bultimas unidades\b|\bpoucas unidades\b|\bestoque limitado\b|"
    r"\bderniers (?:exemplaires|articles)\b|\bstock limite\b|\bquantite limitee\b|"
    r"\bnur noch wenige\b|\bwenige (?:stuck )?(?:auf lager|verfugbar)\b|\bgeringer bestand\b|"
    r"\bultimi (?:pezzi|esemplari)\b|\bpochi pezzi\b|\bscorte limitate\b|"
    r"残りわずか|数量限定|在庫わずか|残り少",
    _FLAGS,
)
_PREORDER = re.compile(
    r"\bpre[- ]?orders?\b|\bpreorder\b|\bpre[- ]?sale\b|\bpresale\b|\bback[- ]?order|"
    r"\bpreventa\b|\bpre[- ]?venta\b|\bpre[- ]?reserva\b|\bpre[- ]?venda\b|\bpre[- ]?commande\b|"
    r"\bprecommande\b|\bvorbestell|\bvorbestellung\b|\bprevendita\b|\bpreordina\b|\bpre ordine\b|"
    r"予約受付|予約商品|予約販売|予約",
    _FLAGS,
)
_IN_STOCK = re.compile(
    r"\bin[ -]?stock\b|\binstock\b|\bavailable\b|\bready to ship\b|\bships? (?:today|within)|"
    r"\badd to (?:cart|bag|basket)\b|\bbuy now\b|\bonlineonly\b|\binventoryavailable\b|"
    r"\ben stock\b|\bdisponible\b|\bdisponibles\b|\bdisponibilidad inmediata\b|"
    r"\bagregar al carrito\b|\bañadir al carrito\b|\banadir al carrito\b|\bcomprar\b|"
    r"\bem estoque\b|\bdisponivel\b|\badicionar ao carrinho\b|"
    r"\ben stock\b|\bdisponible\b|\bajouter au panier\b|\ben magasin\b|"
    r"\bauf lager\b|\bverfugbar\b|\blieferbar\b|\bin den warenkorb\b|"
    r"\bdisponibile\b|\bdisponibili\b|\bin magazzino\b|\baggiungi al carrello\b|"
    r"在庫あり|在庫有り|在庫有|カートに入れる|通常在庫|即納",
    _FLAGS,
)
_NUMBER_ONLY = re.compile(r"^\s*(\d{1,6})\s*$")
_ZERO = re.compile(r"\b0\s+(?:left|units?|unidades?)\b|\bquedan?\s+0\b", _FLAGS)


@dataclass(frozen=True)
class StockReading:
    """Result of reading stock text."""

    status: str = STATUS_UNKNOWN
    quantity: int | None = None
    source: str | None = None  # sel | ld | inv | meta | attr | text | dom | custom
    reason: str | None = None  # the text that decided it (shown in the UI)

    @property
    def in_stock(self) -> bool | None:
        """Tri-state flag kept for older consumers (preorder/unknown -> None)."""
        if self.status in AVAILABLE_STATUSES:
            return True
        return False if self.status == STATUS_OUT else None


def _fold(text: str) -> str:
    """Lowercase and drop Latin accents (keeps kana/kanji intact)."""
    out: list[str] = []
    for ch in unicodedata.normalize("NFKD", text):
        if "\u0300" <= ch <= "\u036f":
            continue
        out.append(ch)
    folded = "".join(out).lower().replace("\u2019", "'").replace("u ltim", "ultim")
    return re.sub(r"\s+", " ", folded).strip()


def _snippet(original: str, start: int, end: int) -> str:
    lo, hi = max(0, start - 10), min(len(original), end + 15)
    return original[lo:hi].strip()[:80]


def _from_quantity(quantity: int) -> str:
    if quantity <= 0:
        return STATUS_OUT
    if quantity == 1:
        return STATUS_LAST_ONE
    return STATUS_LOW if quantity <= LOW_STOCK_THRESHOLD else STATUS_IN_STOCK


def read_text(text: str | None) -> StockReading:
    """Interpret one piece of text (no source tag)."""
    if not text or not text.strip():
        return StockReading()
    original = text.strip()[:MAX_TEXT]
    folded = _fold(original)
    if _ZERO.search(folded):
        return StockReading(STATUS_OUT, 0, reason=original[:80])
    # "only 2 left" must win over a generic "available" and over "Unavailable" substrings.
    out = _OUT.search(folded)
    if out:
        return StockReading(STATUS_OUT, 0 if re.search(r"\b0\b", folded) else None,
                            reason=_snippet(folded, out.start(), out.end()))
    for pattern in _QTY_PATTERNS:
        found = pattern.search(folded)
        if not found:
            continue
        number = next((g for g in found.groups() if g), None)
        if number is None:
            continue
        quantity = int(number)
        return StockReading(_from_quantity(quantity), quantity,
                            reason=_snippet(folded, found.start(), found.end()))
    for pattern, status in ((_LAST_ONE, STATUS_LAST_ONE), (_LOW, STATUS_LOW),
                            (_PREORDER, STATUS_PREORDER), (_IN_STOCK, STATUS_IN_STOCK)):
        found = pattern.search(folded)
        if found:
            quantity = 1 if status == STATUS_LAST_ONE else None
            return StockReading(status, quantity,
                                reason=_snippet(folded, found.start(), found.end()))
    return StockReading()


def read_custom(text: str, pattern: dict[str, object] | None) -> StockReading | None:
    """Apply a per-watch regex ``{"regex", "status"?, "group"?}``; None when it does not match."""
    if not pattern or not isinstance(pattern.get("regex"), str):
        return None
    try:
        found = re.search(str(pattern["regex"])[:MAX_CUSTOM_REGEX], text[:MAX_TEXT], _FLAGS)
    except re.error:
        return None
    if not found:
        return None
    quantity: int | None = None
    group = pattern.get("group", "qty")
    try:
        raw = found.group(group) if isinstance(group, str | int) else None
    except IndexError:
        raw = None
    if raw and str(raw).strip().isdigit():
        quantity = int(str(raw).strip())
    declared = pattern.get("status")
    if declared in STOCK_STATUSES and declared != STATUS_UNKNOWN:
        status = str(declared)
    else:
        status = _from_quantity(quantity) if quantity is not None else STATUS_IN_STOCK
    return StockReading(status, quantity, "custom", found.group(0)[:80])


def _split(stock_text: str) -> list[tuple[str | None, str]]:
    parts: list[tuple[str | None, str]] = []
    for raw in stock_text.split(" | "):
        raw = raw.strip()
        if not raw:
            continue
        tag = _TAG.match(raw)
        parts.append((tag.group(1).lower(), raw[tag.end():]) if tag else (None, raw))
    return parts


def read_stock(
    stock_text: str | None, custom_pattern: dict[str, object] | None = None
) -> StockReading:
    """Combine every tagged segment into one reading (see module docstring)."""
    if not stock_text or not stock_text.strip():
        return StockReading()
    best = StockReading()
    for tag, text in _split(stock_text):
        custom = read_custom(text, custom_pattern)
        if custom is not None:
            return custom
        if tag in {"inv", "attr", "sel"} and _NUMBER_ONLY.match(text):
            quantity = int(text.strip())
            reading = StockReading(_from_quantity(quantity), quantity, tag, text.strip())
        else:
            parsed = read_text(text)
            reading = StockReading(parsed.status, parsed.quantity, tag or "text", parsed.reason)
        if tag == "sel" and reading.status != STATUS_UNKNOWN:
            return reading
        if _RANK[reading.status] > _RANK[best.status]:
            best = reading
    return best
