"""Build catalog items from the Redump DATs published by libretro-database.

Redump DATs have the same clrmamepro shape as No-Intro. Differences handled here:

- a disc may have several ``rom`` lines (tracks); the first one (data track)
  provides the CRC used for metadata and ``external_id``;
- the same disc can be listed several times with different serials: collapsed;
- multi-disc games are listed one entry per disc (``(Disc 1)``, ``(Disc 2)``);
  one catalog item is produced per *edition* and the discs go to
  ``custom_fields.discs``.
"""

from __future__ import annotations

import re
from pathlib import Path

from scripts.gen_catalog import nointro

_DISC_TAG = re.compile(r"^Disc\s+(\d+)(?:\s+of\s+\d+)?$", re.IGNORECASE)


def edition_name(head: str, tags: list[str]) -> tuple[str, int | None]:
    """Name without ``Disc N`` tags and the disc number (None if single disc)."""
    disc: int | None = None
    kept: list[str] = []
    for tag in tags:
        m = _DISC_TAG.match(tag)
        if m:
            disc = int(m.group(1))
        else:
            kept.append(tag)
    return head + "".join(f" ({t})" for t in kept), disc


def group_editions(entries: list[dict]) -> list[list[dict]]:
    """Group per-disc DAT entries into editions.

    ``entries`` carry ``key`` (name without disc tag), ``disc`` (int|None) and
    ``crc``. A second entry with an already used disc number of the same key is a
    different pressing and starts a new edition.
    """
    editions: dict[str, list[dict[int, dict]]] = {}
    order: list[tuple[str, int]] = []
    for entry in entries:
        slot = entry["disc"] or 1
        pressings = editions.setdefault(entry["key"], [])
        target = next((p for p in pressings if slot not in p), None)
        if target is None:
            target = {}
            pressings.append(target)
            order.append((entry["key"], len(pressings) - 1))
        target[slot] = entry
    return [[ed[d] for d in sorted(ed)] for key, idx in order for ed in [editions[key][idx]]]


def build_items(
    *,
    system_id: str,
    platform_label: str,
    dat_system: str,
    thumbs_repo: str,
    cache_dir: Path,
    use_network: bool,
    report: list[str],
    thumbs: nointro.ThumbIndex | None = None,
) -> list[dict]:
    dats = nointro.fetch_dats(dat_system, cache_dir, use_network=use_network, source="redump")
    meta = nointro.metadata_by_crc(dats)
    thumbs = thumbs or nointro.ThumbIndex(thumbs_repo, cache_dir, use_network=use_network)

    entries: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for game in nointro.parse_dat(dats["no-intro"]):
        name = str(game.get("name", "")).strip()
        if not name:
            continue
        parsed = nointro.release_flags(game, name)
        if parsed is None:
            report.append(f"skip (not a retail release): {name}")
            continue
        head, tags, info, _unl = parsed
        info["variation"] = [v for v in info["variation"] if not _DISC_TAG.match(v)]
        rom = game.get("rom") if isinstance(game.get("rom"), dict) else {}
        crc = str(rom.get("crc", "")).upper()
        if (name, crc) in seen:  # same disc listed again under another serial
            continue
        seen.add((name, crc))
        key, disc = edition_name(head, tags)
        entries.append({
            "name": name, "head": head, "tags": tags, "info": info, "crc": crc, "key": key,
            "disc": disc, "serial": str(game.get("serial") or rom.get("serial") or "") or None,
        })

    items: list[dict] = []
    used_ids: set[str] = set()
    for edition in group_editions(entries):
        first = edition[0]
        names = [e["name"] for e in edition] + [first["key"]]
        region = "/".join(first["info"]["regions"]) or None
        images, match = thumbs.images(names, first["head"], region)
        if not images:
            report.append(f"no image: {first['name']}")
        discs = None
        if len(edition) > 1 or first["disc"] is not None:
            discs = [
                {"disc": e["disc"] or i + 1, "redump_name": e["name"], "crc32": e["crc"] or None,
                 "serial": e["serial"]}
                for i, e in enumerate(edition)
            ]
            discs = [{k: v for k, v in d.items() if v is not None} for d in discs]
        item = nointro.make_item(
            prefix="redump", system_id=system_id, platform_label=platform_label,
            name=first["key"], head=first["head"], info=first["info"], crc=first["crc"],
            meta=nointro.clean_meta(meta, first["crc"]), images=images, match=match,
            source_label="Redump via libretro-database", name_key="redump_name",
            extra_custom={"discs": discs, "disc_count": len(edition) if discs else None},
            serial=first["serial"], dat_system=dat_system, dat_source="redump",
        )
        if item["external_id"] in used_ids:  # extremely rare crc clash
            continue
        used_ids.add(item["external_id"])
        items.append(item)
    return items
