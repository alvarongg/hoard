# ruff: noqa: E501
"""Curated work (obra) classification for Tolkien-related Minotauro books.

Each rule is ``(work_id, original_title, regex)`` matched, in order, against the
accent-stripped lowercase ``title + subtitle`` of an edition. The first hit wins,
so specific rules (film tie-ins, art books) come before the generic ones.
``related_items_group`` = UUID5 of the work id.
"""

from __future__ import annotations

import re
import unicodedata
import uuid

NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://github.com/alvarongg/hoard/catalog/books-minotauro-tolkien")

# (work_id, original title or None, regex on normalized "title subtitle")
WORKS: list[tuple[str, str | None, str]] = [
    # --- Companions, art and film tie-ins first (they mention the main titles) ---
    ("lotr-film-guide", "The Lord of the Rings Official Movie Guide", r"guia oficial de la pelicula"),
    ("lotr-film-album", None, r"album de la pelicula"),
    ("lotr-colouring-films", "The Lord of the Rings: The Movies Coloring Book", r"anillos.*colorear"),
    ("tolkien-colouring", "The World of Tolkien Coloring Book", r"mundo de tolkien.*colorear"),
    ("lotr-tarot", "The Lord of the Rings Tarot", r"\btarot\b"),
    ("lotr-sketchbook", "The Lord of the Rings Sketchbook", r"anillos.*cuaderno de bocetos"),
    ("hobbit-sketchbook", "The Hobbit Sketchbook", r"cuaderno de bocetos de el hobbit"),
    ("middle-earth-travel-sketchbook", "Middle-earth Travel Sketchbook", r"cuaderno de viaje"),
    ("lotr-art", "The Art of The Lord of the Rings by J.R.R. Tolkien", r"arte de el senor de los anillos"),
    ("hobbit-art", "The Art of The Hobbit by J.R.R. Tolkien", r"arte de el hobbit"),
    ("gollum-guide", None, r"anillos:? gollum"),
    ("hobbits-of-tolkien", "The Hobbits of Tolkien", r"hobbits de tolkien"),
    ("tolkien-cookbook-world", "Recipes from the World of Tolkien", r"recetas del mundo de tolkien|libro de cocina"),
    ("tolkien-elf-recipes", "Elven Recipes", r"recetas de los elfos"),
    ("tolkien-dark-powers", "The Dark Powers of Tolkien", r"poderes oscuros"),
    ("tolkien-heroes", "The Heroes of Tolkien", r"heroes de tolkien"),
    ("tolkien-illustrated-world", "An Illustrated Encyclopedia of Tolkien", r"mundo ilustrado de tolkien"),
    ("tolkien-atlas-day", "A Tolkien Atlas", r"un atlas de tolkien"),
    ("tolkien-atlas-fonstad", "The Atlas of Middle-earth", r"atlas de la tierra media"),
    ("tolkien-map-middle-earth", None, r"mapa de la tierra media"),
    ("tolkien-map-beleriand", "Beleriand map", r"al oeste de las montanas"),
    ("tolkien-worlds", "The Worlds of J.R.R. Tolkien", r"mundos de j\. ?r\. ?r\. tolkien"),
    ("tolkien-great-war", "Tolkien and the Great War", r"tolkien y la gran guerra"),
    ("tolkien-treasures", "Tolkien: Treasures", r"tolkien\.? tesoros"),
    ("tolkien-maker", "Tolkien: Maker of Middle-earth", r"creador de la tierra media"),
    ("tolkien-artist-illustrator", "J.R.R. Tolkien: Artist and Illustrator", r"artista e ilustrador"),
    ("tolkien-pictures", "Pictures by J.R.R. Tolkien", r"pinturas y dibujos"),
    ("tolkien-biography", "J.R.R. Tolkien: A Biography", r"^j\. ?r\. ?r\. tolkien[.,]? una biografia"),
    ("tolkien-man-myth", "Tolkien: Man and Myth", r"hombre y mito|senor de la tierra media"),
    ("tolkien-ring", "The Ring of Tolkien", r"anillo de tolkien"),
    ("tolkien-realm", None, r"reino de tolkien"),
    ("tolkien-world-edelfeldt", None, r"^(el )?mundo de tolkien$"),
    ("tolkien-elven-language", "Quenya grammar", r"lengua de los elfos"),
    ("tolkien-road-to-middle-earth", "The Road to Middle-Earth", r"camino a la tierra media"),
    ("tolkien-complete-guide", "The Complete Guide to Middle-earth", r"guia completa de la tierra media"),
    ("tolkien-faq", None, r"j\. ?r\. ?r\. tolkien.*preguntas frecuentes"),
    ("tolkien-journey-ring", None, r"viaje del anillo"),
    ("tolkien-dark-wood", None, r"bosque negro"),
    ("tolkien-guide-pocket", None, r"^tolkien$"),
    ("tolkien-middle-earth-book", None, r"^la tierra media$"),
    # --- Tolkien's own works ---
    ("home-compilation-1", "The History of Middle-earth (new edition) 1", r"^historia de la tierra media 1"),
    ("home-compilation-2", "The History of Middle-earth (new edition) 2", r"^historia de la tierra media 2"),
    ("home-compilation-3", "The History of Middle-earth (new edition) 3", r"^historia de la tierra media 3"),
    ("lotr", "The Lord of the Rings", r"comunidad del anillo / ii"),
    ("lotr-appendices", "The Lord of the Rings: Appendices", r"anillos.*apendices"),
    ("lotr-fellowship", "The Fellowship of the Ring",
     r"comunidad del anillo|anillos(:| -)? ?(i|1)( |$)|anillos n. 01"),
    ("lotr-two-towers", "The Two Towers", r"dos torres|anillos(:| -)? ?(ii|2)( |$)|anillos n. 02"),
    ("lotr-return-of-the-king", "The Return of the King",
     r"retorno del rey|anillos(:| -)? ?(iii|3)( |$)|anillos n. 03"),
    ("lotr", "The Lord of the Rings", r"se.?or de los anillos|lord of the rings"),
    ("hobbit", "The Hobbit", r"\bhobbit\b"),
    ("silmarillion", "The Silmarillion", r"silmarill"),
    ("unfinished-tales", "Unfinished Tales of Númenor and Middle-earth", r"cuentos inconclusos"),
    ("children-of-hurin", "The Children of Húrin", r"hijos de hurin|narn i chin"),
    ("beren-luthien", "Beren and Lúthien", r"beren y luthien"),
    ("fall-of-gondolin", "The Fall of Gondolin", r"caida de gondolin"),
    ("fall-of-numenor", "The Fall of Númenor", r"caida de numenor"),
    ("home-lost-tales-1", "The Book of Lost Tales, Part One", r"cuentos perdidos i$|cuentos perdidos 1"),
    ("home-lost-tales-2", "The Book of Lost Tales, Part Two", r"cuentos perdidos ii$"),
    ("home-lays-of-beleriand", "The Lays of Beleriand", r"baladas de beleriand"),
    ("home-shaping", "The Shaping of Middle-earth", r"formacion de la tierra media"),
    ("home-lost-road", "The Lost Road and Other Writings", r"camino perdido"),
    ("home-return-of-shadow", "The Return of the Shadow", r"retorno de la sombra"),
    ("home-treason-isengard", "The Treason of Isengard", r"traicion de isengard"),
    ("home-war-of-ring", "The War of the Ring", r"guerra del anillo"),
    ("home-end-third-age", "Sauron Defeated / The End of the Third Age", r"fin de la tercera edad"),
    ("home-morgoths-ring", "Morgoth's Ring", r"anillo de morgoth"),
    ("home-war-of-jewels", "The War of the Jewels", r"guerra de las joyas"),
    ("home-peoples", "The Peoples of Middle-earth", r"pueblos de la tierra media"),
    ("father-christmas-letters", "Letters from Father Christmas", r"cartas de papa noel"),
    ("letters", "The Letters of J.R.R. Tolkien", r"^cartas( |$)"),
    ("roverandom", "Roverandom", r"roverandom"),
    ("farmer-giles-niggle-wootton", "Farmer Giles of Ham / Leaf by Niggle / Smith of Wootton Major",
     r"egidio.*(niggle|herrero)|^relatos"),
    ("farmer-giles", "Farmer Giles of Ham", r"egidio"),
    ("smith-wootton-major", "Smith of Wootton Major", r"herrero de woot"),
    ("tree-and-leaf", "Tree and Leaf", r"arbol y hoja"),
    ("mr-bliss", "Mr. Bliss", r"senor bliss"),
    ("monsters-critics", "The Monsters and the Critics and Other Essays", r"monstruos y los criticos|monstruos y los criticos"),
    ("poems", "Poems", r"poemas de j"),
    ("bilbos-last-song", "Bilbo's Last Song", r"ultima cancion de bilbo"),
    ("story-of-kullervo", "The Story of Kullervo", r"historia de kullervo"),
    ("lay-aotrou-itroun", "The Lay of Aotrou and Itroun", r"aotrou"),
    ("sigurd-gudrun", "The Legend of Sigurd and Gudrún", r"sigurd"),
    ("fall-of-arthur", "The Fall of Arthur", r"caida de arturo"),
    ("finn-hengest", "Finn and Hengest", r"finn and hengest"),
    ("nature-of-middle-earth", "The Nature of Middle-earth", r"naturaleza de la tierra media"),
    ("tales-perilous-realm", "Tales from the Perilous Realm", r"reino peligroso"),
    ("children-box-set", None, r"estuche infantil|minilibros"),
    ("beowulf", "Beowulf: The Monsters and the Critics", r"beowulf"),
]

_COMPILED = [(wid, orig, re.compile(rx)) for wid, orig, rx in WORKS]
ORIGINAL_TITLES = {wid: orig for wid, orig, _ in WORKS}


def normalize(text: str) -> str:
    """Lowercase, strip accents/punctuation noise (keeps '.', ':' and word chars)."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = text.replace("º", "").replace("ª", "")
    text = re.sub(r"[^\w.:/ ,-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def classify(title: str, subtitle: str | None = None) -> str | None:
    """Return the curated work id for an edition title, or None."""
    text = normalize(f"{title} {subtitle or ''}")
    for wid, _orig, rx in _COMPILED:
        if rx.search(text):
            return wid
    return None


def fallback_work_id(title: str) -> str:
    """Stable id for editions that match no curated rule (grouped by normalized title)."""
    text = normalize(title)
    text = re.sub(r"\b(ilustrad[oa].*|1\. ?edicion.*|ed\.?)$", "", text).strip(" .-:,")
    return "other-" + re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def group_uuid(work_id: str) -> str:
    return str(uuid.uuid5(NAMESPACE, work_id))
