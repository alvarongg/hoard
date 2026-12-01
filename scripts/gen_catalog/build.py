"""CLI to generate game catalogs (format v2) and update the manifest.

Usage (offline/local; never runs in the app):

    python3 -m scripts.gen_catalog.build --system snes
    python3 -m scripts.gen_catalog.build --system all

Platforms are defined in ``scripts/gen_catalog/platforms.py``. Add
``--no-network`` to build only from the on-disk cache.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

from scripts.gen_catalog import nointro, platforms, redump, sources, wikiimages, wikipedia

REPO_ROOT = Path(__file__).resolve().parents[2]
CATALOGS_DIR = REPO_ROOT / "catalogs"
CACHE_DIR = Path(__file__).resolve().parent / ".cache"

SCHEMA_VERSION = "2.0"
# Field limits enforced by the import service.
LIMITS = {"title": 500, "region": 50, "language": 50, "variation": 200,
          "developer": 200, "publisher": 200, "cover_image_url": 1000}


def _dump(obj: object) -> str:
    """Deterministic JSON: sorted keys, UTF-8, stable indent."""
    return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def file_name(cfg: dict[str, Any]) -> str:
    return f"{cfg['id']}.v1.json"


def enforce_limits(items: list[dict], report: list[str]) -> None:
    """Truncate over-long fields so every item imports cleanly (logged)."""
    for item in items:
        for field, limit in LIMITS.items():
            if field == "cover_image_url":
                continue  # never truncate a URL: over-long image URLs are dropped below
            value = item.get(field)
            if isinstance(value, str) and len(value) > limit:
                report.append(f"truncated {field} ({len(value)}>{limit}): {item['external_id']}")
                item[field] = value[:limit]
        images = item.get("images") or []
        kept = [i for i in images if len(i["url"]) <= LIMITS["cover_image_url"]]
        if len(kept) != len(images):
            report.append(f"dropped over-long image url: {item['external_id']}")
        item["images"] = kept
        item["cover_image_url"] = item["images"][0]["url"] if item["images"] else None


def catalog_sources(cfg: dict[str, Any], items: list[dict]) -> list[dict]:
    """Every source used to build the catalog file (format v2.1)."""
    out: list[dict] = []
    if cfg["source"] == "wikipedia":
        out += [sources.src(f"Wikipedia: {p}", sources.wiki_url(p), "data") for p in wikipedia.PAGES[cfg["id"]]]
        out.append(sources.src("Wikipedia (infobox images)", "https://en.wikipedia.org/", "image"))
    else:
        field = "redump" if cfg["source"] == "redump" else "no-intro"
        for part in cfg["parts"]:
            out.append(sources.dat_source(field, part["dat"], "data"))
            for f in nointro.META_FIELDS:
                cached = CACHE_DIR / "libretro-database" / f / f"{part['dat']}.dat"
                if cached.is_file() and cached.stat().st_size > 0:
                    out.append(sources.dat_source(f, part["dat"], "metadata"))
        for repo in dict.fromkeys(p["thumbs"] for p in cfg["parts"]):
            out.append(sources.src(f"libretro-thumbnails: {repo}", sources.THUMBS_REPO.format(repo=repo), "image"))
    used = {i["custom_fields"].get("image_match") for i in items}
    if "wikipedia" in used and cfg["source"] != "wikipedia":
        out.append(sources.src("Wikipedia (infobox images)", "https://en.wikipedia.org/", "image"))
    if "wikidata" in used:
        out.append(sources.src("Wikidata (P18 / P3383 / P154 via Wikimedia Commons)",
                               "https://www.wikidata.org/", "image"))
    out.append(sources.src("PriceCharting (candidate links, unverified)", "https://www.pricecharting.com/", "metadata"))
    return sources.dedupe(out)


def envelope(cfg: dict[str, Any], items: list[dict]) -> dict:
    stype, sname, surl = platforms.BRAND_SOURCE[cfg["source"]]
    return {
        "schema_version": SCHEMA_VERSION,
        "entity_type": "catalog",
        "catalog": {
            "id": cfg["id"],
            "name": cfg["name"],
            "system": cfg["id"],
            "version": cfg["version"],
            "description": cfg["description"],
            "kind": "videogame",
            "brand": cfg["brand"],
            "platform": cfg["platform"],
            "media": cfg["media"],
            "components": platforms.components_for(cfg),
            "source_type": stype,
            "source_name": sname,
            "source_url": surl,
            "target_sub_category": {"category": "Videojuegos", "sub_category": cfg["sub_category"]},
            "sources": catalog_sources(cfg, items),
        },
        "items": items,
    }


def collect_items(
    cfg: dict[str, Any], *, use_network: bool, report: list[str], today: _dt.date | None = None
) -> list[dict]:
    if cfg["source"] == "wikipedia":
        return wikipedia.build_items(cfg, CACHE_DIR, use_network=use_network, report=report, today=today)
    module = redump if cfg["source"] == "redump" else nointro
    items: list[dict] = []
    for part in cfg["parts"]:
        items += module.build_items(
            system_id=part["id"], platform_label=part["label"], dat_system=part["dat"],
            thumbs_repo=part["thumbs"], cache_dir=CACHE_DIR, use_network=use_network, report=report,
        )
    return items


def build_platform(
    cid: str, *, use_network: bool = True, require_image: bool = False,
    today: _dt.date | None = None, use_photo_fallback: bool = True,
) -> dict:
    cfg = platforms.get_platform(cid)
    report: list[str] = []
    items = collect_items(cfg, use_network=use_network, report=report, today=today)
    if use_photo_fallback:
        fallback = wikiimages.apply(items, CACHE_DIR, use_network=use_network)
        report.append(f"photo fallback: {fallback}")
    dropped = 0
    # Image-less rows are only dropped for DAT-based catalogs (Wikipedia ones may lack art).
    if require_image and cfg["source"] != "wikipedia":
        report.extend(f"dropped (no image found): {i['title']}" for i in items if not i["images"])
        dropped = sum(1 for i in items if not i["images"])
        items = [i for i in items if i["images"]]
    enforce_limits(items, report)
    items.sort(key=lambda i: (i["title"].lower(), i["custom_fields"].get("platform", ""),
                              i.get("region") or "", i.get("variation") or "", i["external_id"]))
    content = _dump(envelope(cfg, items))
    CATALOGS_DIR.mkdir(parents=True, exist_ok=True)
    (CATALOGS_DIR / file_name(cfg)).write_text(content, encoding="utf-8")
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    (CACHE_DIR / f"{cid}.report.txt").write_text("\n".join(report), encoding="utf-8")
    _update_manifest(cfg, len(items), content)
    return {"system": cid, "dropped": dropped, "size_bytes": len(content.encode("utf-8")),
            **summarize(items)}


def summarize(items: list[dict]) -> dict:
    return {
        "items": len(items),
        "with_image": sum(1 for i in items if i.get("images")),
        "exact_image": sum(1 for i in items if i["custom_fields"].get("image_match") == "exact"),
        "by_match": dict(sorted(Counter(
            i["custom_fields"].get("image_match") for i in items if i.get("images")).items(), key=str)),
        "groups": len({i["related_items_group"] for i in items}),
    }


def _update_manifest(cfg: dict[str, Any], item_count: int, content: str) -> None:
    manifest_path = CATALOGS_DIR / "manifest.json"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"schema_version": "1.0", "catalogs": []}

    checksum = "sha256:" + hashlib.sha256(content.encode("utf-8")).hexdigest()
    now = _dt.datetime.now(_dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    previous = next((c for c in manifest.get("catalogs", []) if c.get("id") == cfg["id"]), None)
    if previous and previous.get("checksum") == checksum and previous.get("version") == cfg["version"]:
        now = previous.get("updated_at", now)  # unchanged file: keep the diff empty
    entry = {
        "id": cfg["id"],
        "name": cfg["name"],
        "description": cfg["description"],
        "system": cfg["id"],
        "version": cfg["version"],
        "item_count": item_count,
        "updated_at": now,
        "path": file_name(cfg),
        "checksum": checksum,
    }
    catalogs = [c for c in manifest.get("catalogs", []) if c.get("id") != cfg["id"]]
    catalogs.append(entry)
    catalogs.sort(key=lambda c: c["id"])
    manifest["catalogs"] = catalogs
    manifest["generated_at"] = max(
        (c["updated_at"] for c in catalogs), default=now
    )
    manifest_path.write_text(_dump(manifest), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate game catalogs (format v2).")
    parser.add_argument(
        "--system", required=True, choices=["all", *platforms.all_ids(), *platforms.UNAVAILABLE]
    )
    parser.add_argument("--no-network", action="store_true")
    parser.add_argument(
        "--require-image", action="store_true",
        help="drop DAT items with no image (default: keep them; the app shows a placeholder)",
    )
    args = parser.parse_args()
    ids = platforms.all_ids() if args.system == "all" else [args.system]
    failures: list[str] = []
    for cid in ids:
        if cid in platforms.UNAVAILABLE:
            print(f"[{cid}] not generated: {platforms.UNAVAILABLE[cid]}")
            continue
        try:
            print(build_platform(cid, use_network=not args.no_network,
                                 require_image=args.require_image), flush=True)
        except Exception as exc:  # noqa: BLE001 - keep building the other platforms
            failures.append(f"{cid}: {exc}")
            print(f"[{cid}] FAILED: {exc}", flush=True)
    if args.system == "all":
        for cid, why in platforms.UNAVAILABLE.items():
            print(f"[{cid}] not generated: {why}")
    if failures:
        raise SystemExit("failed: " + "; ".join(failures))


if __name__ == "__main__":
    main()
