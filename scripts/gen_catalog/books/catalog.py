# ruff: noqa: E501
"""Normalise, merge and emit the Minotauro/Tolkien book catalog (format v2 + v2.1)."""

from __future__ import annotations

import datetime as _dt
import re
from typing import Any

from scripts.gen_catalog.books import fetch, works

CATALOG_ID = "books-minotauro-tolkien"
CATALOG_VERSION = "1.0.0"
OL = "https://openlibrary.org"
COVERS = "https://covers.openlibrary.org/b/id/{cid}-L.jpg"
GB_SEARCH = "https://www.googleapis.com/books/v1/volumes"

CFG = {
    "id": CATALOG_ID,
    "name": "Libros Minotauro: J.R.R. Tolkien",
    "description": (
        "Ediciones de Editorial Minotauro de J.R.R. Tolkien y sobre Tolkien "
        "(España, Argentina, México y Colombia): cada ISBN/formato/año es una edición."
    ),
    "version": CATALOG_VERSION,
}

TOLKIEN_RE = re.compile(
    r"tolkien|anillos|hobbit|tierra media|silmarill|hurin|numenor|beleriand|gondolin|luthien|"
    r"kullervo|sigurd|arturo|bilbo|elfos|elfenomeno|niggle|wootton|woot[to]n|egidio|bliss|isengard|"
    r"morgoth|cuentos inconclusos|cuentos perdidos|guerra de las joyas|guerra del anillo|"
    r"retorno de la sombra|camino perdido|fin de la tercera|monstruos y los criticos|papa noel|"
    r"aotrou|finn and hengest|arbol y hoja|gollum|tarot|bosque negro|reino peligroso|"
    r"herrero de|roverandom|beowulf|relatos|poemas de j|^cartas$|reino de tolkien|viaje del anillo"
)
CATALOG_SOURCES = [
    {"name": "Open Library", "url": "https://openlibrary.org/dev/docs/api/search", "kind": "data"},
    {"name": "Open Library Covers", "url": "https://openlibrary.org/dev/docs/api/covers", "kind": "image"},
    {"name": "Google Books API", "url": "https://developers.google.com/books/docs/v1/using", "kind": "metadata"},
]

# Fixes for obvious typos in source titles, keyed by ISBN-13.
TITLE_FIXES = {
    "9789505471850": "El Silmarillion",
    "9789505471867": "Los Hijos de Húrin",
    "9788445071793": "El Señor de los Anillos",
    "9788445071540": "La Guerra de las Joyas",
    "9788445072288": "Las Cartas de Papá Noel",
    "9788445071212": "Cartas",
    "9789505471034": "Los Hijos de Húrin",
    "9789505471140": "El Señor de los Anillos I: La Comunidad del Anillo",
    "9789505471164": "El Señor de los Anillos III: El Retorno del Rey",
    "9788445070321": "El Señor de los Anillos",
}


# ---------------------------------------------------------------- ISBN


def clean_isbn(raw: str | None) -> str:
    return re.sub(r"[^0-9Xx]", "", raw or "").upper()


def isbn10_to_13(isbn10: str) -> str | None:
    s = clean_isbn(isbn10)
    if len(s) != 10 or not re.fullmatch(r"\d{9}[\dX]", s):
        return None
    core = "978" + s[:9]
    check = (10 - sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(core)) % 10) % 10
    return core + str(check)


def isbn13_to_10(isbn13: str) -> str | None:
    s = clean_isbn(isbn13)
    if len(s) != 13 or not s.startswith("978") or not s.isdigit():
        return None
    core = s[3:12]
    total = sum((10 - i) * int(c) for i, c in enumerate(core))
    check = (11 - total % 11) % 11
    return core + ("X" if check == 10 else str(check))


def valid_isbn13(s: str) -> bool:
    if len(s) != 13 or not s.isdigit():
        return False
    return sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(s)) % 10 == 0


def normalize_isbn(raw: str | None) -> str | None:
    """Any ISBN-10/13 string -> valid ISBN-13 (None when invalid)."""
    s = clean_isbn(raw)
    if len(s) == 13 and valid_isbn13(s):
        return s
    if len(s) == 10:
        return isbn10_to_13(s)
    return None


_ISBN_COUNTRY = (
    ("97884", "ES"), ("978950", "AR"), ("978987", "AR"), ("978968", "MX"), ("978970", "MX"),
    ("978607", "MX"), ("978958", "CO"), ("978956", "CL"),
)
_PLACE_COUNTRY = (
    (r"argentina|buenos aires", "AR"), (r"mexico|méxico|m\u00e9xico", "MX"),
    (r"espa|spain|barcelona|madrid|navarra", "ES"),
)


def country_from(places: list[str] | None, isbn13: str | None) -> str | None:
    for prefix, code in _ISBN_COUNTRY:  # registrant group is the more reliable signal
        if isbn13 and isbn13.startswith(prefix):
            return code
    text = " ".join(places or []).lower()
    for rx, code in _PLACE_COUNTRY:
        if text and re.search(rx, text):
            return code
    return None


# ---------------------------------------------------------------- dates / formats

_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def parse_date(raw: str | None) -> tuple[int | None, str | None]:
    """(year, ISO date when the full day is known)."""
    text = (raw or "").strip()
    m = re.fullmatch(r"([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})", text)
    if m and m.group(1).lower() in _MONTHS:
        d = _dt.date(int(m.group(3)), _MONTHS[m.group(1).lower()], int(m.group(2)))
        return d.year, d.isoformat()
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if m:
        try:
            d = _dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            return d.year, d.isoformat()
        except ValueError:
            pass
    m = re.search(r"\b(19\d{2}|20\d{2})\b", text)
    return (int(m.group(1)) if m else None), None


def normalize_format(raw: str | None, title: str = "") -> str | None:
    text = (raw or "").lower()
    if "estuche" in title.lower():
        return "estuche"
    if "epub" in text:
        return "epub"
    if "mass market" in text or "bolsillo" in text or "pocket" in text:
        return "bolsillo"
    if "hardcover" in text or "tapa dura" in text:
        return "tapa dura"
    if "paperback" in text or "rústica" in text or "rustica" in text:
        return "rústica"
    if "flexibound" in text:
        return "flexibound"
    return None


# ---------------------------------------------------------------- titles


def tidy_title(title: str) -> str:
    t = re.sub(r"\s+", " ", (title or "").strip())
    t = re.sub(r"\s*-\s*\d+\.\s*edici[oó]n\.?$", "", t, flags=re.I)
    t = re.sub(r"\s*-\s*Tapa Dura\s*-?$", "", t, flags=re.I)
    if t.isupper() and len(t) > 3:
        t = t.title()
    m = re.fullmatch(r"(.+?),\s*(El|La|Los|Las)", t, flags=re.I)
    if m:
        t = f"{m.group(2).capitalize()} {m.group(1)}"
    return t.strip()


def _text(value: Any) -> str:
    if isinstance(value, dict):
        return str(value.get("value", ""))
    return str(value or "")


# ---------------------------------------------------------------- normalised editions


def from_openlibrary(rec: dict[str, Any]) -> dict[str, Any]:
    olid = rec["key"].rsplit("/", 1)[-1]
    isbn13s = [n for n in (normalize_isbn(i) for i in rec.get("isbn_13") or []) if n]
    isbn10s = [clean_isbn(i) for i in rec.get("isbn_10") or []]
    isbn13 = isbn13s[0] if isbn13s else next((n for n in (normalize_isbn(i) for i in isbn10s) if n), None)
    year, iso = parse_date(rec.get("publish_date"))
    title = tidy_title(rec.get("title", ""))
    contributions = rec.get("contributions") or []
    by = rec.get("by_statement") or ""
    translators = [re.sub(r"\s*\(Translator\)", "", c) for c in contributions if "(Translator)" in c]
    m = re.search(r"traducci[oó]n de ([^;\[\]]+)", by)
    if m and not translators:
        translators = [p.strip(" .") for p in re.split(r" y |, ", m.group(1)) if p.strip(" .")]
    illustrators = [re.sub(r"\s*\(Illustrator\)", "", c) for c in contributions if "(Illustrator)" in c]
    m = re.search(r"[Ii]lustrad[oa] por ([^.]+)$", title)
    if m and not illustrators:
        illustrators = [p.strip() for p in re.split(r", | y ", m.group(1)) if p.strip()]
    series = [s for s in rec.get("series") or [] if isinstance(s, str)]
    lang = [lang_["key"].rsplit("/", 1)[-1] for lang_ in rec.get("languages") or []]
    return {
        "ol_ids": [olid],
        "title": title,
        "subtitle": (rec.get("subtitle") or None),
        "isbn13": isbn13,
        "isbn10": (isbn10s[0] if isbn10s else (isbn13_to_10(isbn13) if isbn13 else None)),
        "year": year,
        "date": iso,
        "places": rec.get("publish_places") or [],
        "format": normalize_format(rec.get("physical_format"), title),
        "pages": rec.get("number_of_pages") if isinstance(rec.get("number_of_pages"), int) else None,
        "covers": [c for c in rec.get("covers") or [] if isinstance(c, int) and c > 0],
        "gb_thumbs": [],
        "publishers": rec.get("publishers") or [],
        "work_authors": (rec.get("_work") or {}).get("authors") or [],
        "work_key": (rec.get("_work") or {}).get("key"),
        "translators": translators,
        "illustrators": illustrators,
        "original_title": rec.get("translation_of") or None,
        "series": series[0] if series else None,
        "edition": rec.get("edition_name") or None,
        "languages": lang,
        "description": _text(rec.get("description")) or None,
        "gb_ids": [],
        "sources": [("Open Library", f"{OL}/books/{olid}")],
    }


def from_google(volume: dict[str, Any]) -> dict[str, Any] | None:
    info = volume.get("volumeInfo") or {}
    ids = {i.get("type"): i.get("identifier") for i in info.get("industryIdentifiers") or []}
    isbn13 = normalize_isbn(ids.get("ISBN_13")) or normalize_isbn(ids.get("ISBN_10"))
    if not isbn13 or "minotauro" not in (info.get("publisher") or "").lower():
        return None
    year, iso = parse_date(info.get("publishedDate"))
    thumb = (info.get("imageLinks") or {}).get("thumbnail")
    if thumb:
        thumb = thumb.replace("http://", "https://").replace("&edge=curl", "")
    return {
        "ol_ids": [],
        "title": tidy_title(info.get("title") or ""),
        "subtitle": info.get("subtitle"),
        "isbn13": isbn13,
        "isbn10": isbn13_to_10(isbn13),
        "year": year,
        "date": iso,
        "places": [],
        "format": None,
        "pages": info.get("pageCount") if isinstance(info.get("pageCount"), int) and info["pageCount"] > 0 else None,
        "covers": [],
        "gb_thumbs": [thumb] if thumb else [],
        "publishers": [info.get("publisher", "")],
        "work_authors": info.get("authors") or [],
        "work_key": None,
        "translators": [],
        "illustrators": [],
        "original_title": None,
        "series": None,
        "edition": None,
        "languages": [info["language"]] if info.get("language") else [],
        "description": info.get("description"),
        "gb_ids": [volume.get("id")] if volume.get("id") else [],
        "sources": [("Google Books", f"https://books.google.com/books?id={volume['id']}")] if volume.get("id") else [],
    }


# ---------------------------------------------------------------- relevance / merge


def is_relevant(ed: dict[str, Any]) -> bool:
    """Spanish-language Tolkien-related edition (drops other languages and unrelated books)."""
    langs = set(ed["languages"])
    if langs and "spa" not in langs and "es" not in langs:
        return False
    if ed["isbn13"] is None and not ed["title"]:
        return False
    text = works.normalize(f"{ed['title']} {ed['subtitle'] or ''}")
    if "epub" == ed["format"]:
        return False
    return bool(TOLKIEN_RE.search(text)) or any("tolkien" in a.lower() for a in ed["work_authors"])


def _score(ed: dict[str, Any]) -> int:
    return (
        2 * bool(ed["covers"]) + bool(ed["pages"]) + bool(ed["format"]) + bool(ed["places"])
        + bool(ed["date"]) + bool(ed["subtitle"]) + bool(ed["translators"]) + bool(ed["original_title"])
        + bool(ed["series"]) + bool(ed["edition"])
    )


def merge_key(ed: dict[str, Any]) -> str:
    if ed["isbn13"]:
        return f"isbn:{ed['isbn13']}"
    return f"t:{works.normalize(ed['title'])}|{ed['year']}|{ed['format']}"


def merge_editions(editions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge by ISBN-13 (else title+year+format); the richest record wins, gaps filled from the rest."""
    buckets: dict[str, list[dict[str, Any]]] = {}
    for ed in editions:
        buckets.setdefault(merge_key(ed), []).append(ed)
    merged: list[dict[str, Any]] = []
    for key in sorted(buckets):
        group = sorted(buckets[key], key=lambda e: (-_score(e), e["ol_ids"] or [""]))
        base = dict(group[0])
        for other in group[1:]:
            for field, value in other.items():
                if field in ("ol_ids", "covers", "gb_thumbs", "gb_ids", "sources", "places", "translators",
                             "illustrators", "work_authors", "publishers", "languages"):
                    for v in value:
                        if v not in base[field]:
                            base[field] = [*base[field], v]
                elif not base.get(field) and value:
                    base[field] = value
        merged.append(base)
    return merged


# ---------------------------------------------------------------- work + item

_BAD_AUTHORS = ("ʻ",)
_LOTR_VOLUMES = {"lotr", "lotr-fellowship", "lotr-two-towers", "lotr-return-of-the-king", "lotr-appendices"}


def authors_for(ed: dict[str, Any]) -> list[str]:
    out = []
    for a in ed["work_authors"]:
        if any(b in a for b in _BAD_AUTHORS) or a in ("Various",) or a in out:
            continue
        out.append(a)
    return out


def work_id_for(ed: dict[str, Any]) -> str:
    wid = works.classify(ed["title"], ed["subtitle"]) or works.fallback_work_id(ed["title"])
    authors = authors_for(ed)
    if wid in _LOTR_VOLUMES and authors and not any("tolkien" in a.lower() for a in authors):
        return f"{wid}-film-companion"  # photo guides / art books titled after a volume
    return wid


def build_item(ed: dict[str, Any]) -> dict[str, Any]:
    isbn13 = ed["isbn13"]
    wid = work_id_for(ed)
    title = TITLE_FIXES.get(isbn13 or "", ed["title"])
    country = country_from(ed["places"], isbn13)
    first_ol = ed["ol_ids"][0] if ed["ol_ids"] else None
    page_url = f"{OL}/books/{first_ol}" if first_ol else None
    images: list[dict[str, str]] = []
    for cid in ed["covers"]:
        img = {"url": COVERS.format(cid=cid), "type": "box_front", "source": "Open Library Covers"}
        if page_url:
            img["page_url"] = page_url
        images.append(img)
    if not images:
        for url in ed["gb_thumbs"]:
            img = {"url": url, "type": "box_front", "source": "Google Books"}
            if ed["gb_ids"]:
                img["page_url"] = f"https://books.google.com/books?id={ed['gb_ids'][0]}"
            images.append(img)
    sources = [{"name": n, "url": u, "kind": "data"} for n, u in ed["sources"]]
    for img in images:
        if img.get("page_url"):
            sources.append({"name": img["source"], "url": img["page_url"], "kind": "image"})
    authors = authors_for(ed)
    original = ed["original_title"] or works.ORIGINAL_TITLES.get(wid)
    custom: dict[str, Any] = {
        "author": ", ".join(authors) if authors else None,
        "translator": ", ".join(ed["translators"]) or None,
        "illustrator": ", ".join(ed["illustrators"]) or None,
        "isbn": isbn13,
        "isbn10": ed["isbn10"],
        "pages": ed["pages"],
        "format": ed["format"],
        "edition": ed["edition"],
        "collection": ed["series"],
        "original_title": original,
        "work": wid,
        "publisher": "Minotauro",
        "country": country,
        "description": ed["description"],
    }
    item: dict[str, Any] = {
        "external_id": f"isbn:{isbn13}" if isbn13 else f"ol:{first_ol}",
        "title": title,
        "subtitle": ed["subtitle"],
        "language": "es",
        "country": country,
        "publisher": "Minotauro",
        "release_year": ed["year"],
        "release_date": ed["date"],
        "related_items_group": works.group_uuid(wid),
        "variation": _variation(ed),
        "cover_image_url": images[0]["url"] if images else None,
        "images": images,
        "sources": sources,
        "custom_fields": {k: v for k, v in custom.items() if v is not None},
    }
    return {k: v for k, v in item.items() if v is not None or k in ("cover_image_url", "release_year")}


def _variation(ed: dict[str, Any]) -> str | None:
    parts = [p for p in (ed["format"], str(ed["year"]) if ed["year"] else None) if p]
    return " · ".join(parts) or None


# ---------------------------------------------------------------- pipeline


def google_editions(*, use_network: bool = True) -> list[dict[str, Any]]:
    """Minotauro/Tolkien volumes from Google Books (empty when unreachable or quota exhausted)."""
    out: list[dict[str, Any]] = []
    for query in ("inpublisher:minotauro+inauthor:tolkien", "inpublisher:minotauro+tolkien"):
        start = 0
        while True:
            url = f"{GB_SEARCH}?q={query}&maxResults=40&startIndex={start}"
            data = fetch.get_json(url, use_network=use_network)
            if not data or not data.get("items"):
                break
            for vol in data["items"]:
                ed = from_google(vol)
                if ed:
                    out.append(ed)
            start += 40
            if start >= data.get("totalItems", 0) or start > 400:
                break
    return out


def build_items(raw_ol: list[dict[str, Any]], raw_gb: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    eds = [from_openlibrary(r) for r in raw_ol]
    eds += raw_gb or []
    eds = [e for e in eds if is_relevant(e)]
    items = [build_item(e) for e in merge_editions(eds)]
    items.sort(key=lambda i: (i["related_items_group"], i.get("release_year") or 0, i["title"].lower(), i["external_id"]))
    items.sort(key=lambda i: (i["custom_fields"]["work"], i.get("release_year") or 0, i["external_id"]))
    return items


def envelope(items: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "schema_version": "2.0",
        "entity_type": "catalog",
        "catalog": {
            "id": CFG["id"],
            "name": CFG["name"],
            "system": CFG["id"],
            "version": CFG["version"],
            "description": CFG["description"],
            "kind": "book",
            "brand": "Minotauro",
            "platform": None,
            "media": None,
            "components": [
                {"key": "book", "name_es": "Libro", "name_en": "Book", "role": "primary", "default": True},
                {"key": "dust_jacket", "name_es": "Sobrecubierta", "name_en": "Dust jacket",
                 "role": "packaging", "default": False},
                {"key": "slipcase", "name_es": "Estuche", "name_en": "Slipcase", "role": "packaging", "default": False},
                {"key": "obi", "name_es": "Obi", "name_en": "Obi", "role": "insert", "default": False},
                {"key": "extras", "name_es": "Extras", "name_en": "Extras", "role": "accessory", "default": False},
            ],
            "source_type": "api",
            "source_name": "Open Library + Google Books",
            "source_url": "https://openlibrary.org",
            "sources": CATALOG_SOURCES,
            "target_sub_category": {"category": "Libros", "sub_category": "Minotauro"},
        },
        "items": items,
    }


def summarize(items: list[dict[str, Any]]) -> dict[str, Any]:
    by_work: dict[str, int] = {}
    by_country: dict[str, int] = {}
    for i in items:
        by_work[i["custom_fields"]["work"]] = by_work.get(i["custom_fields"]["work"], 0) + 1
        by_country[i.get("country") or "?"] = by_country.get(i.get("country") or "?", 0) + 1
    return {
        "items": len(items),
        "with_cover": sum(1 for i in items if i["images"]),
        "without_cover": sum(1 for i in items if not i["images"]),
        "by_country": dict(sorted(by_country.items())),
        "by_work": dict(sorted(by_work.items())),
    }


def generate(*, use_network: bool = True) -> dict[str, Any]:
    from scripts.gen_catalog import build
    from scripts.gen_catalog.books import collect

    raw_ol = collect.collect_editions(use_network=use_network)
    raw_gb = google_editions(use_network=use_network)
    items = build_items(raw_ol, raw_gb)
    content = build._dump(envelope(items))
    build.CATALOGS_DIR.mkdir(parents=True, exist_ok=True)
    (build.CATALOGS_DIR / f"{CATALOG_ID}.v1.json").write_text(content, encoding="utf-8")
    build._update_manifest(CFG, len(items), content)
    return {"google_books_records": len(raw_gb), **summarize(items)}


def main() -> None:
    import argparse
    import json

    parser = argparse.ArgumentParser(description="Generate the Minotauro/Tolkien book catalog.")
    parser.add_argument("--no-network", action="store_true")
    args = parser.parse_args()
    print(json.dumps(generate(use_network=not args.no_network), ensure_ascii=False, indent=1))

