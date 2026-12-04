"""Analyse how many catalog items would collapse under a variant key (read-only)."""
import collections
import glob
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from core.variant_key import compute_variant_key  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "catalogs")
SKIP = ("hw-", "acc-", "books", "manifest")


def main() -> None:
    total = groups = 0
    per = []
    examples = []
    for path in sorted(glob.glob(os.path.join(ROOT, "*.v1.json"))):
        name = os.path.basename(path)
        if name.startswith(SKIP):
            continue
        data = json.load(open(path))
        by_key = collections.defaultdict(list)
        for it in data["items"]:
            key = compute_variant_key(
                data["catalog"].get("platform"), it["title"], it.get("variation"),
                it.get("is_limited_edition", False),
            )
            by_key[key].append(it)
        total += len(data["items"])
        groups += len(by_key)
        per.append((name, len(data["items"]), len(by_key)))
        multi = [v for v in by_key.values() if len(v) > 1]
        multi.sort(key=len, reverse=True)
        examples.extend((name, v) for v in multi[:2])
    for n, i, g in per:
        print(f"{n:22} items={i:6} groups={g:6} collapsed={i - g:6}")
    print(f"TOTAL items={total} groups={groups} collapsed={total - groups}")
    for name, v in examples[:14]:
        print("\n##", name, v[0]["title"], "| var:", v[0].get("variation"))
        for it in v[:6]:
            cf = it["custom_fields"]
            print("   ", it.get("region"), it.get("language"), "|",
                  cf.get("redump_name") or cf.get("no_intro_name"))


if __name__ == "__main__":
    main()
