"""Sources, image pages and PriceCharting links for hardware / accessory catalogs.

``enrich_doc`` is called by ``hardware.finalize`` (so every build emits the fields) and
by the CLI below, which post-processes the existing ``hw-*`` / ``acc-*`` files offline
without changing ids or any other field::

    python3 -m scripts.gen_catalog.hwsources
"""

from __future__ import annotations

import json
import re

from scripts.gen_catalog import pricecharting, sources

CURATED_BLOB = "https://github.com/alvarongg/hoard/blob/main/scripts/gen_catalog/hardware/{pid}.json"
CV_HOME = "https://consolevariations.com/"


def item_sources(item: dict) -> list[dict]:
    cf = item.get("custom_fields", {})
    out: list[dict] = []
    origin, url = cf.get("source"), cf.get("source_url")
    if origin == "consolevariations.com" and url:
        out.append(sources.src("consolevariations.com", url, "data"))
    elif origin == "wikipedia" and url:
        out.append(sources.src(f"Wikipedia: {cf.get('wikipedia_article') or url.rsplit('/', 1)[-1]}", url, "data"))
    elif origin == "curated" and url and url.startswith("http"):
        label = "Wikipedia" if "wikipedia.org" in url else "Curated reference"
        out.append(sources.src(f"{label}: {url.rsplit('/', 1)[-1]}"[:300], url, "data"))
    article = cf.get("wikipedia_article")
    if article and cf.get("wikipedia_verified"):
        out.append(sources.src(f"Wikipedia: {article}", sources.wiki_url(article), "metadata"))
    return out


def enrich_item(item: dict, pid: str) -> None:
    cf = item.get("custom_fields", {})
    item["sources"] = sources.dedupe(item_sources(item))
    sources.add_image_pages(item, fallback_page=cf.get("source_url") if cf.get("source") == "consolevariations.com"
                            else None)
    if item.get("sources"):
        item["sources"] = sources.dedupe(item["sources"])
    link = pricecharting.hardware_link(pid, cf.get("platform"), item.get("region"), item["title"])
    if link:
        item["external_links"] = [link]
    else:
        item.pop("external_links", None)


def catalog_sources(doc: dict, pid: str) -> list[dict]:
    from scripts.gen_catalog import hardware

    out: list[dict] = []
    if "consolevariations" in doc["catalog"].get("source_type", ""):
        out.append(sources.src("consolevariations.com (con permiso)", CV_HOME, "data"))
    for article in hardware.PLATFORMS.get(pid, {}).get("articles", []):
        out.append(sources.src(f"Wikipedia: {article}", sources.wiki_url(article), "data"))
    out.append(sources.src(f"Curated hardware data ({pid})", CURATED_BLOB.format(pid=pid), "data"))
    if any(i.get("images") for i in doc["items"]):
        out.append(sources.src("Wikimedia Commons (free licences)", "https://commons.wikimedia.org/", "image"))
    out.append(sources.src("PriceCharting (candidate links, unverified)", "https://www.pricecharting.com/", "metadata"))
    return sources.dedupe(out)


def enrich_doc(doc: dict) -> dict:
    pid = re.sub(r"^(?:hw|acc)-", "", doc["catalog"]["id"])
    for item in doc["items"]:
        enrich_item(item, pid)
    doc["catalog"]["sources"] = catalog_sources(doc, pid)
    return doc


def _ver(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in v.split("."))


def main() -> None:
    from scripts.gen_catalog import build as b
    from scripts.gen_catalog import consolevariations_build as cvb
    from scripts.gen_catalog import hardware

    for path in sorted([*b.CATALOGS_DIR.glob("hw-*.v1.json"), *b.CATALOGS_DIR.glob("acc-*.v1.json")]):
        doc = json.loads(path.read_text(encoding="utf-8"))
        enrich_doc(doc)
        cat = doc["catalog"]
        target = cvb.CV_VERSION if "consolevariations" in cat.get("source_type", "") else hardware.CATALOG_VERSION
        if _ver(cat["version"]) < _ver(target):
            cat["version"] = target
        content = b._dump(doc)
        path.write_text(content, encoding="utf-8")
        b._update_manifest({"id": cat["id"], "name": cat["name"], "description": cat["description"],
                            "version": cat["version"], "file": path.name}, len(doc["items"]), content)
        print(cat["id"], cat["version"], len(doc["items"]))


if __name__ == "__main__":
    main()
