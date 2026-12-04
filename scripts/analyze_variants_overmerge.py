"""Find groups whose raw source-name tags (minus locale) differ: possible over-merge."""
import collections
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from core.variant_key import _is_locale_token, compute_variant_key  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "catalogs")


def raw_edition(item: dict) -> tuple:
    cf = item["custom_fields"]
    name = cf.get("redump_name") or cf.get("no_intro_name") or ""
    tags = []
    for group in re.findall(r"\(([^)]*)\)", name):
        tags.extend(t.strip() for t in group.split(",") if t.strip())
    return tuple(sorted(t for t in tags if not _is_locale_token(t)))


def main(only: str) -> None:
    for path in sorted(glob.glob(os.path.join(ROOT, only + ".v1.json"))):
        data = json.load(open(path))
        groups = collections.defaultdict(list)
        for it in data["items"]:
            k = compute_variant_key(data["catalog"].get("platform"), it["title"],
                                    it.get("variation"), False)
            groups[k].append(it)
        bad = [g for g in groups.values() if len({raw_edition(i) for i in g}) > 1]
        print(os.path.basename(path), "groups", len(groups), "mixed-edition groups", len(bad))
        tagc = collections.Counter(t for g in bad for i in g for t in raw_edition(i))
        print("  top tags inside mixed groups:", tagc.most_common(15))
        for g in bad[:4]:
            print("  --", g[0]["title"])
            for i in g[:6]:
                cf = i["custom_fields"]
                print("     ", i.get("region"), "|", cf.get("redump_name") or cf.get("no_intro_name"),
                      "| var:", i.get("variation"))


if __name__ == "__main__":
    main(sys.argv[1])
