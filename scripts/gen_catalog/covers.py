"""Match catalog items to box-art images from the libretro-thumbnails repos.

The images are hosted by the libretro-thumbnails GitHub organisation
(No-Intro naming). We only store the URL in ``cover_image_url``; the browser
loads the image directly. Titles with no safe match are left ``None``
(never guessed) and get a placeholder in the UI.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import time
import unicodedata
import urllib.request
from pathlib import Path
from urllib.parse import quote

RAW = "https://raw.githubusercontent.com/libretro-thumbnails/{repo}/master/{kind}/{name}"
# Preference order: real box art, then title screen, then an in-game screenshot.
KINDS = ("Named_Boxarts", "Named_Titles", "Named_Snaps")
TREE = "https://api.github.com/repos/libretro-thumbnails/{repo}/git/trees/master?recursive=1"

REPOS = {
    "nes": "Nintendo_-_Nintendo_Entertainment_System",
    "genesis": "Sega_-_Mega_Drive_-_Genesis",
}

# libretro region tag -> catalog region
_TAG_REGION = {
    "usa": "NA", "canada": "NA", "world": "ANY",
    "europe": "PAL", "australia": "PAL", "germany": "PAL", "france": "PAL",
    "spain": "PAL", "italy": "PAL", "uk": "PAL", "sweden": "PAL", "netherlands": "PAL",
    "japan": "JP", "asia": "JP", "korea": "JP", "china": "JP", "taiwan": "JP",
    "brazil": "BR",
}
_REGION_FALLBACK = ("NA", "PAL", "JP", "BR")
_BAD_TAGS = re.compile(
    r"beta|proto|sample|demo|unl\b|pirate|aftermarket|hack|homebrew|kiosk|"
    r"promo|alt\b|virtual console|switch online|collection|e-reader|\d{4}-\d{2}|"
    r"^\d{4}$|playchoice|famicombox|^pd$|^pd\b|wii|namco museum",
    re.I,
)
_ARTICLE = re.compile(r"^(the|a|an|el|la|los|las|le|les|der|die|das)\s+", re.I)


def normalize_title(title: str) -> str:
    """Comparable key: accents, case, punctuation and articles removed."""
    t = unicodedata.normalize("NFKD", title)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    t = t.replace("&", " and ")
    m = re.match(r"^(.*?),\s*(the|a|an)$", t.strip())  # "Legend of Zelda, The"
    if m:
        t = f"{m.group(2)} {m.group(1)}"
    t = _ARTICLE.sub("", t)
    return re.sub(r"[^a-z0-9]+", "", t)


def parse_name(filename: str) -> tuple[str, list[str]] | None:
    """Split ``Title (USA) (Rev 1).png`` into ``(title, [tags])``; None if unusable."""
    if not filename.endswith(".png") or "[" in filename:
        return None
    stem = filename[:-4]
    head, _, rest = stem.partition(" (")
    tags = re.findall(r"\(([^)]*)\)", "(" + rest) if rest else []
    if any(_BAD_TAGS.search(t) for t in tags):
        return None
    return head.strip(), tags


def _regions_of(tags: list[str]) -> set[str]:
    found: set[str] = set()
    for tag in tags:
        for part in re.split(r"[,/]\s*", tag):
            region = _TAG_REGION.get(part.strip().lower())
            if region:
                found.add(region)
    return found


def build_index(names: list[str]) -> dict[str, list[tuple[str, set[str]]]]:
    """normalized title -> [(filename, regions)] (clean files only)."""
    index: dict[str, list[tuple[str, set[str]]]] = {}
    for name in sorted(names):
        parsed = parse_name(name)
        if not parsed:
            continue
        title, tags = parsed
        key = normalize_title(title)
        if key:
            index.setdefault(key, []).append((name, _regions_of(tags)))
    return index


def pick(index: dict, title: str, region: str | None) -> str | None:
    candidates = index.get(normalize_title(title))
    if not candidates:
        return None
    order = [region] if region else []
    order += [r for r in _REGION_FALLBACK if r != region]
    for wanted in order:
        for name, regions in candidates:
            if wanted in regions or "ANY" in regions:
                return name
    return candidates[0][0]


def _gh_get(url: str) -> dict:
    """GET a GitHub API URL (authenticated when a token is available)."""
    headers = {"User-Agent": "hoard-catalog-generator/1.0", "Accept": "application/vnd.github+json"}
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if not token:
        try:
            token = subprocess.run(  # noqa: S603, S607
                ["gh", "auth", "token"], capture_output=True, text=True, timeout=20, check=False
            ).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            token = ""
    if token:
        headers["Authorization"] = f"Bearer {token}"
    last: Exception | None = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers=headers)  # noqa: S310
            with urllib.request.urlopen(req, timeout=180) as resp:  # noqa: S310
                return json.loads(resp.read())
        except Exception as exc:  # noqa: BLE001 - retry on any transient failure
            last = exc
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"GitHub API failed for {url}: {last}")


def _tree_names(repo: str) -> dict[str, list[str]]:
    """File names per kind folder; falls back to one request per folder when the
    recursive tree is truncated or unavailable (very large repos)."""
    names: dict[str, list[str]] = {}
    try:
        tree = _gh_get(TREE.format(repo=repo))
        if tree.get("truncated"):
            raise RuntimeError("truncated")
        for kind in KINDS:
            prefix = kind + "/"
            names[kind] = sorted(
                e["path"][len(prefix):] for e in tree.get("tree", []) if e["path"].startswith(prefix)
            )
        return names
    except RuntimeError:
        pass
    root = _gh_get(f"https://api.github.com/repos/libretro-thumbnails/{repo}/git/trees/master")
    shas = {e["path"]: e["sha"] for e in root.get("tree", [])}
    for kind in KINDS:
        if kind not in shas:
            names[kind] = []
            continue
        sub = _gh_get(f"https://api.github.com/repos/libretro-thumbnails/{repo}/git/trees/{shas[kind]}")
        if sub.get("truncated"):
            raise RuntimeError(f"{repo}/{kind} listing truncated")
        names[kind] = sorted(e["path"] for e in sub.get("tree", []) if e["type"] == "blob")
    return names


def fetch_names(
    repo: str, cache_dir: Path, *, use_network: bool = True
) -> dict[str, list[str]]:
    """File names per image folder (``{kind: [names]}``), cached on disk."""
    cache = cache_dir / f"covers-{repo}.json"
    if cache.is_file():
        data = json.loads(cache.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    if not use_network:
        raise FileNotFoundError(f"no covers cache for {repo}")
    names = _tree_names(repo)
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(names), encoding="utf-8")
    return names


def _indexes(names: dict[str, list[str]]) -> dict[str, dict]:
    return {kind: build_index(names.get(kind, [])) for kind in KINDS}


def _url(repo: str, kind: str, name: str) -> str:
    return RAW.format(repo=repo, kind=kind, name=quote(name))


def apply_covers(items: list[dict], system: str, names: dict[str, list[str]]) -> int:
    """Set ``cover_image_url`` on matching items. Returns how many matched."""
    repo = REPOS[system]
    indexes = _indexes(names)
    matched = 0
    for item in items:
        url = None
        for kind in KINDS:
            name = pick(indexes[kind], item["title"], item.get("region"))
            if name:
                url = _url(repo, kind, name)
                break
        item["cover_image_url"] = url
        matched += 1 if url else 0
    return matched


def clean_title(head: str) -> str:
    """No-Intro file title -> display title (``Foo - Bar, The`` -> ``The Foo: Bar``)."""
    title = head.replace(" - ", ": ")
    m = re.match(r"^(.*?),\s*(The|A|An)$", title)
    if m:
        title = f"{m.group(2)} {m.group(1)}"
    m = re.match(r"^(.*?),\s*(The|A|An):\s*(.*)$", title)  # "Foo, The: Bar"
    if m:
        title = f"{m.group(2)} {m.group(1)}: {m.group(3)}"
    return title


def extra_items(system: str, names: dict[str, list[str]], have_keys: set[str]) -> list[dict]:
    """Catalog items for clean No-Intro releases missing from the Wikidata set.

    Wikidata coverage of retro consoles is partial (e.g. no Sonic on Genesis),
    so the image lists, which follow the No-Intro dat, complete it.
    """
    repo = REPOS[system]
    indexes = _indexes(names)
    keys = sorted({k for idx in indexes.values() for k in idx})
    out: list[dict] = []
    for key in keys:
        if key in have_keys:
            continue
        kind = next(k for k in KINDS if key in indexes[k])
        candidates = indexes[kind][key]
        name, regions = candidates[0]
        for wanted in _REGION_FALLBACK:
            hit = next((c for c in candidates if wanted in c[1] or "ANY" in c[1]), None)
            if hit:
                name, regions = hit
                break
        parsed = parse_name(name)
        if not parsed:
            continue
        released = sorted(
            {r for idx in indexes.values() for _n, rs in idx.get(key, []) for r in rs} - {"ANY"}
        )
        out.append(
            {
                "external_id": f"nointro:{system}:{key}",
                "title": clean_title(parsed[0]),
                "region": next((r for r in _REGION_FALLBACK if r in regions), None),
                "cover_image_url": _url(repo, kind, name),
                "custom_fields": {
                    "released_regions": released,
                    "source": "libretro-thumbnails (No-Intro naming)",
                },
            }
        )
    return out
