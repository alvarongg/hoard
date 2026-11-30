"""CLI to generate a catalog JSON from Wikidata and update the manifest.

Usage (offline/local; never runs in the app):

    python -m scripts.gen_catalog.build --system nes
    python -m scripts.gen_catalog.build --system genesis

Add --no-network to build only from the on-disk SPARQL cache.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
from pathlib import Path

from scripts.gen_catalog import covers, nointro
from scripts.gen_catalog.mapper import map_rows, sparql_query
from scripts.gen_catalog.wikidata import run_query

REPO_ROOT = Path(__file__).resolve().parents[2]
CATALOGS_DIR = REPO_ROOT / "catalogs"
CACHE_DIR = Path(__file__).resolve().parent / ".cache"

# Catalogs built from No-Intro DATs: one item per release (region/revision).
NOINTRO_SYSTEMS = {
    "gameboy": {
        "name": "Nintendo Game Boy / Game Boy Color",
        "description": "Todas las ediciones de Game Boy y Game Boy Color (No-Intro)",
        "sub_category": "Game Boy",
        "file": "gameboy.v1.json",
        "version": "1.0.0",
        "platforms": [
            {"label": "Game Boy", "id": "gb", "dat": "Nintendo - Game Boy",
             "thumbs": "Nintendo_-_Game_Boy"},
            {"label": "Game Boy Color", "id": "gbc", "dat": "Nintendo - Game Boy Color",
             "thumbs": "Nintendo_-_Game_Boy_Color"},
        ],
    },
    "gba": {
        "name": "Nintendo Game Boy Advance",
        "description": "Todas las ediciones de Game Boy Advance (No-Intro)",
        "sub_category": "Game Boy Advance",
        "file": "gba.v1.json",
        "version": "1.0.0",
        "platforms": [
            {"label": "Game Boy Advance", "id": "gba", "dat": "Nintendo - Game Boy Advance",
             "thumbs": "Nintendo_-_Game_Boy_Advance"},
        ],
    },
}

SYSTEMS = {
    "nes": {
        "platform_qid": "Q172742",
        "name": "Nintendo Entertainment System / Famicom",
        "description": "Juegos de NES/Famicom (Wikidata)",
        "sub_category": "NES",
        "file": "nes.v1.json",
        "version": "1.1.0",
    },
    "genesis": {
        "platform_qid": "Q10677",
        "name": "Sega Genesis / Mega Drive",
        "description": "Juegos de Sega Genesis/Mega Drive (Wikidata)",
        "sub_category": "Genesis",
        "file": "genesis.v1.json",
        "version": "1.1.0",
    },
}


def _dump(obj: object) -> str:
    """Deterministic JSON: sorted keys, UTF-8, stable indent."""
    return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def build_nointro_system(
    system: str, *, use_network: bool = True, require_image: bool = True
) -> dict:
    cfg = NOINTRO_SYSTEMS[system]
    report: list[str] = []
    items: list[dict] = []
    for platform in cfg["platforms"]:
        items += nointro.build_items(
            system_id=platform["id"],
            platform_label=platform["label"],
            dat_system=platform["dat"],
            thumbs_repo=platform["thumbs"],
            cache_dir=CACHE_DIR,
            use_network=use_network,
            report=report,
        )
    if require_image:
        report.extend(f"dropped (no image found): {i['title']}" for i in items if not i["cover_image_url"])
        items = [i for i in items if i["cover_image_url"]]
    items.sort(key=lambda i: (i["title"].lower(), i["custom_fields"].get("platform", ""),
                              i.get("region") or "", i.get("variation") or ""))
    envelope = {
        "schema_version": "1.0",
        "entity_type": "catalog",
        "catalog": {
            "id": system,
            "name": cfg["name"],
            "system": system,
            "version": cfg["version"],
            "description": cfg["description"],
            "source_type": "no-intro",
            "source_name": "No-Intro DAT (libretro-database) + libretro-thumbnails",
            "source_url": "https://github.com/libretro/libretro-database",
            "target_sub_category": {"category": "Video Games", "sub_category": cfg["sub_category"]},
        },
        "items": items,
    }
    CATALOGS_DIR.mkdir(parents=True, exist_ok=True)
    content = _dump(envelope)
    (CATALOGS_DIR / cfg["file"]).write_text(content, encoding="utf-8")
    if report:
        (CACHE_DIR / f"{system}.report.txt").write_text("\n".join(report), encoding="utf-8")
    _update_manifest(system, cfg, len(items), content)
    return {"system": system, "gaps": len(report), "covers": len(items), **nointro.summarize(items)}


def build_system(
    system: str,
    *,
    use_network: bool = True,
    with_covers: bool = True,
    require_image: bool = True,
) -> dict:
    cfg = SYSTEMS[system]
    report: list[str] = []
    result = run_query(
        sparql_query(cfg["platform_qid"]),
        cache_dir=CACHE_DIR,
        use_network=use_network,
    )
    items = map_rows(result, report=report)
    matched = 0
    if with_covers:
        names = covers.fetch_names(covers.REPOS[system], CACHE_DIR, use_network=use_network)
        matched = covers.apply_covers(items, system, names)
        have = {covers.normalize_title(i["title"]) for i in items}
        extra = covers.extra_items(system, names, have)
        items = sorted(
            items + extra, key=lambda i: (i["title"].lower(), i.get("region") or "")
        )
        if require_image:
            dropped = [i["title"] for i in items if not i.get("cover_image_url")]
            items = [i for i in items if i.get("cover_image_url")]
            report.extend(f"dropped (no image found): {t}" for t in dropped)

    envelope = {
        "schema_version": "1.0",
        "entity_type": "catalog",
        "catalog": {
            "id": system,
            "name": cfg["name"],
            "system": system,
            "version": cfg["version"],
            "description": cfg["description"],
            "source_type": "wikidata",
            "source_name": f"Wikidata — {cfg['name']}",
            "source_url": "https://query.wikidata.org/",
            "target_sub_category": {
                "category": "Video Games",
                "sub_category": cfg["sub_category"],
            },
        },
        "items": items,
    }

    CATALOGS_DIR.mkdir(parents=True, exist_ok=True)
    out_file = CATALOGS_DIR / cfg["file"]
    content = _dump(envelope)
    out_file.write_text(content, encoding="utf-8")

    if report:
        report_file = CACHE_DIR / f"{system}.report.txt"
        report_file.write_text("\n".join(report), encoding="utf-8")

    _update_manifest(system, cfg, len(items), content)
    return {"system": system, "items": len(items), "gaps": len(report), "covers": matched}


def _update_manifest(
    system: str, cfg: dict, item_count: int, content: str
) -> None:
    manifest_path = CATALOGS_DIR / "manifest.json"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"schema_version": "1.0", "catalogs": []}

    checksum = "sha256:" + hashlib.sha256(
        content.encode("utf-8")
    ).hexdigest()
    now = _dt.datetime.now(_dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    entry = {
        "id": system,
        "name": cfg["name"],
        "description": cfg["description"],
        "system": system,
        "version": cfg["version"],
        "item_count": item_count,
        "updated_at": now,
        "path": cfg["file"],
        "checksum": checksum,
    }

    catalogs = [c for c in manifest.get("catalogs", []) if c.get("id") != system]
    catalogs.append(entry)
    catalogs.sort(key=lambda c: c["id"])
    manifest["catalogs"] = catalogs
    manifest["generated_at"] = now
    manifest_path.write_text(_dump(manifest), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a catalog JSON.")
    parser.add_argument("--system", required=True, choices=sorted({*SYSTEMS, *NOINTRO_SYSTEMS}))
    parser.add_argument("--no-network", action="store_true")
    parser.add_argument(
        "--keep-imageless", action="store_true", help="keep items with no image"
    )
    parser.add_argument("--no-covers", action="store_true", help="skip box-art URLs")
    args = parser.parse_args()
    if args.system in NOINTRO_SYSTEMS:
        summary = build_nointro_system(
            args.system, use_network=not args.no_network, require_image=not args.keep_imageless
        )
        print(summary)
        return
    summary = build_system(
        args.system, use_network=not args.no_network, with_covers=not args.no_covers,
        require_image=not args.keep_imageless,
    )
    print(
        f"[{summary['system']}] wrote {summary['items']} items, "
        f"{summary['gaps']} gaps logged, {summary['covers']} covers."
    )


if __name__ == "__main__":
    main()
