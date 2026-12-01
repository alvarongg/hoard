"""Stricter title normalizer and fuzzy lookup over one libretro-thumbnails repo.

Used as a fallback after the exact and same-game matches. It never crosses
platforms: every ``ThumbIndex`` belongs to exactly one thumbnails repo (and
Game Boy / Game Boy Color have separate repos).
"""

from __future__ import annotations

import re
import unicodedata

from scripts.gen_catalog import covers

_ROMAN = {"ii": 2, "iii": 3, "iv": 4, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "xi": 11, "xii": 12,
          "xiii": 13, "xiv": 14, "xv": 15, "xvi": 16, "xvii": 17, "xviii": 18, "xix": 19, "xx": 20}
# I, V and X stay as words: "Mega Man X" is not "Mega Man 10".
_EDITION = re.compile(
    r"\b(?:(?:special|collector'?s|collectors|deluxe|limited|gold|platinum|ultimate|complete|premium|"
    r"standard|anniversary|legendary|definitive|enhanced|extended|expanded|remastered|hd)\s+edition|"
    r"game of the year(?:\s+edition)?|goty(?:\s+edition)?|greatest hits|player'?s choice|platinum hits|"
    r"best hits|essentials|the best|director'?s cut|budget)\b",
    re.IGNORECASE,
)


def strict_key(title: str) -> str:
    """Comparable key: accents, case, punctuation, articles, edition/revision tags removed;
    ``&`` = ``and``; roman numerals II-XX (except I, V, X) = arabic."""
    t = unicodedata.normalize("NFKD", title)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    t = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", t)  # stray tags left in a title
    t = t.replace("&", " and ").replace("+", " plus ")
    t = re.sub(r"['\u2019]", "", t)
    m = re.match(r"^(.*?),\s*(the|a|an)(?=$|\s|:|-)(.*)$", t.strip())  # "Legend of Zelda, The - X"
    if m:
        t = f"{m.group(2)} {m.group(1)}{m.group(3)}"
    t = _EDITION.sub(" ", t)
    words = [w for w in re.split(r"[^a-z0-9]+", t) if w]
    if words and words[0] in ("the", "a", "an", "el", "la", "los", "las", "le", "les", "der", "die", "das"):
        words = words[1:]
    words = [str(_ROMAN.get(w, w)) for w in words]
    words = [w for w in words if w not in ("and", "of", "the")]
    return "".join(words)


def build_fuzzy_index(names_by_kind: dict[str, list[str]]) -> dict[str, list[tuple[str, str, set[str]]]]:
    """strict key -> [(kind, filename, regions)], clean (non demo/proto/...) files only."""
    index: dict[str, list[tuple[str, str, set[str]]]] = {}
    for kind in covers.KINDS:
        for name in sorted(names_by_kind.get(kind, [])):
            parsed = covers.parse_name(name)
            if not parsed:
                continue
            title, tags = parsed
            key = strict_key(title)
            if key:
                index.setdefault(key, []).append((kind, name, covers._regions_of(tags)))
    return index


def pick_fuzzy(index: dict, title: str, region: str | None) -> list[tuple[str, str]]:
    """Best ``(kind, filename)`` per kind for ``title`` (region-preferred), best kind first."""
    cands = index.get(strict_key(title))
    if not cands:
        return []
    order = [r for r in (region.split("/")[0] if region else None,) if r] + list(covers._REGION_FALLBACK)
    out: list[tuple[str, str]] = []
    for kind in covers.KINDS:
        of_kind = [c for c in cands if c[0] == kind]
        chosen = None
        for wanted in order:
            chosen = next((c for c in of_kind if wanted in c[2] or "ANY" in c[2]), None)
            if chosen:
                break
        chosen = chosen or (of_kind[0] if of_kind else None)
        if chosen:
            out.append((kind, chosen[1]))
    return out
