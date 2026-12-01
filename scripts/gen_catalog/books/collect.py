# ruff: noqa: E501
"""Collect raw Minotauro editions from Open Library (search -> works -> editions)."""

from __future__ import annotations

import re
import urllib.parse
from typing import Any

from scripts.gen_catalog.books import fetch

OL = "https://openlibrary.org"
PUBLISHER_RE = re.compile(r"minotauro", re.I)

SEARCH_FIELDS = "key,title,author_name,first_publish_year,edition_count"

# (label, params) — every search is also restricted to Minotauro by the edition filter.
SEARCHES: list[dict[str, str]] = [
    {"publisher": "Minotauro", "author": "Tolkien"},
    {"q": "tolkien publisher:minotauro"},
    {"q": "publisher:minotauro", "subject": "tolkien"},
    {"q": "publisher:minotauro", "title": "señor de los anillos"},
    {"q": "publisher:minotauro", "title": "hobbit"},
    {"q": "publisher:minotauro", "title": "silmarillion"},
    {"q": "publisher:minotauro", "title": "historia de la tierra media"},
    {"q": "publisher:minotauro", "title": "tolkien"},
    {"q": "publisher:minotauro", "author": "Christopher Tolkien"},
    {"q": "publisher:minotauro", "title": "tierra media"},
    {"q": "publisher:minotauro", "title": "middle-earth"},
    {"q": "publisher:minotauro", "title": "lord of the rings"},
]


def search_url(params: dict[str, str], page: int = 1) -> str:
    q = dict(params)
    q["fields"] = SEARCH_FIELDS
    q["limit"] = "100"
    q["page"] = str(page)
    return f"{OL}/search.json?{urllib.parse.urlencode(q)}"


def is_minotauro(edition: dict[str, Any]) -> bool:
    pubs = edition.get("publishers") or edition.get("publisher") or []
    if isinstance(pubs, str):
        pubs = [pubs]
    return any(PUBLISHER_RE.search(p or "") for p in pubs)


def collect_work_keys(*, use_network: bool = True) -> dict[str, dict[str, Any]]:
    """Return {olid: search doc} for every work/edition key the searches return."""
    found: dict[str, dict[str, Any]] = {}
    for params in SEARCHES:
        page = 1
        while True:
            data = fetch.get_json(search_url(params, page), use_network=use_network)
            if not data:
                break
            for doc in data.get("docs", []):
                found.setdefault(doc["key"], doc)
            if page * 100 >= data.get("numFound", 0):
                break
            page += 1
    return found


def work_editions(work_key: str, *, use_network: bool = True) -> list[dict[str, Any]]:
    """All edition records of a work (paged), unfiltered."""
    out: list[dict[str, Any]] = []
    offset = 0
    while True:
        url = f"{OL}{work_key}/editions.json?limit=100&offset={offset}"
        data = fetch.get_json(url, use_network=use_network)
        if not data:
            break
        entries = data.get("entries", [])
        out += entries
        offset += 100
        if not entries or offset >= data.get("size", 0):
            break
    return out


def collect_editions(*, use_network: bool = True) -> list[dict[str, Any]]:
    """Minotauro editions (raw Open Library records, each tagged with ``_work``)."""
    editions: dict[str, dict[str, Any]] = {}
    for key, doc in sorted(collect_work_keys(use_network=use_network).items()):
        if re.fullmatch(r"/works/OL\d+W", key):
            records = work_editions(key, use_network=use_network)
        else:  # search returned an edition id under /works/..M
            olid = key.rsplit("/", 1)[-1]
            rec = fetch.get_json(f"{OL}/books/{olid}.json", use_network=use_network)
            records = [rec] if rec else []
        for rec in records:
            if not is_minotauro(rec):
                continue
            rec = dict(rec)
            rec["_work"] = {"key": key, "title": doc.get("title"), "authors": doc.get("author_name") or []}
            editions.setdefault(rec["key"], rec)
    return list(editions.values())
