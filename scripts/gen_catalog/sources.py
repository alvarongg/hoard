"""Provenance helpers (CATALOG_FORMAT_V2_1.md): ``sources``, ``images[].page_url``.

Everything here is pure (no network) so it can also post-process existing catalogs.
"""

from __future__ import annotations

import re
from urllib.parse import quote, unquote

DB_BLOB = "https://github.com/libretro/libretro-database/blob/master/metadat/{field}/{system}.dat"
THUMBS_REPO = "https://github.com/libretro-thumbnails/{repo}"
WIKI = "https://en.wikipedia.org/wiki/"
COMMONS = "https://commons.wikimedia.org/wiki/"
_FIELD_LABEL = {
    "no-intro": "No-Intro DAT", "redump": "Redump DAT", "developer": "libretro metadata: developer",
    "publisher": "libretro metadata: publisher", "releaseyear": "libretro metadata: release year",
    "releasemonth": "libretro metadata: release month", "genre": "libretro metadata: genre",
    "serial": "libretro metadata: serial", "franchise": "libretro metadata: franchise",
}


def src(name: str, url: str, kind: str) -> dict:
    return {"name": name, "url": url, "kind": kind}


def dat_url(field: str, system: str) -> str:
    return DB_BLOB.format(field=field, system=quote(system))


def dat_source(field: str, system: str, kind: str) -> dict:
    return src(f"{_FIELD_LABEL[field]} ({system})", dat_url(field, system), kind)


def wiki_url(title: str, anchor: str | None = None) -> str:
    return WIKI + quote(title.replace(" ", "_"), safe="_(),!:'") + (f"#{quote(anchor)}" if anchor else "")


def file_page_url(url: str) -> tuple[str, str] | None:
    """``(page_url, label)`` for an image URL we know the host page of, else None.

    - raw.githubusercontent.com/<org>/<repo>/<branch>/<path> -> GitHub blob page;
    - upload.wikimedia.org/wikipedia/(en|commons)/... -> File: page on that wiki.
    """
    m = re.match(r"https://raw\.githubusercontent\.com/([^/]+)/([^/]+)/([^/]+)/(.+)$", url)
    if m:
        org, repo, branch, path = m.groups()
        return f"https://github.com/{org}/{repo}/blob/{branch}/{path}", unquote(path)
    m = re.match(r"https://(?:upload|thumb)\.wikimedia\.org/wikipedia/(commons|en)/(thumb/)?[0-9a-f]/[0-9a-f]{2}/([^/?]+)", url)
    if m:
        site, _thumb, name = m.groups()
        host = "https://commons.wikimedia.org/wiki/" if site == "commons" else WIKI
        return f"{host}File:{name}", unquote(name)
    return None


def image_source(img: dict) -> dict | None:
    """Item-level ``image`` source for one ``images[]`` entry (needs ``page_url``)."""
    page = img.get("page_url")
    if not page:
        return None
    label = unquote(page.split("/blob/master/", 1)[1] if "/blob/master/" in page else page.rsplit("/", 1)[-1])
    origin = ("libretro-thumbnails" if "libretro-thumbnails" in page
              else "Wikimedia Commons" if "commons.wikimedia" in page
              else "Wikipedia" if "wikipedia.org" in page else "image")
    return src(f"{origin}: {label}"[:300], page, "image")


def add_image_pages(item: dict, fallback_page: str | None = None) -> None:
    """Set ``images[].page_url`` (when derivable) and add ``image`` sources to the item."""
    sources = item.setdefault("sources", [])
    have = {s["url"] for s in sources}
    for img in item.get("images", []):
        if not img.get("page_url"):
            derived = file_page_url(img["url"])
            m = re.search(r"Wikimedia Commons: (File:[^ ]+?) \(", img.get("source", ""))
            if derived:
                img["page_url"] = derived[0]
            elif m:
                img["page_url"] = COMMONS + quote(m.group(1).replace(" ", "_"), safe="_:(),!'")
            elif fallback_page:
                img["page_url"] = fallback_page
        s = image_source(img)
        if s and s["url"] not in have:
            sources.append(s)
            have.add(s["url"])
    if not sources:
        item.pop("sources")


def dedupe(sources: list[dict]) -> list[dict]:
    seen: set[tuple[str, str]] = set()
    out = []
    for s in sources:
        key = (s["url"], s["kind"])
        if key not in seen:
            seen.add(key)
            out.append(s)
    return out
