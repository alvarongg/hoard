#!/usr/bin/env bash
# Monthly catalog refresh: rebuild every catalog in a throwaway worktree and, when
# catalogs/ changed, push a branch and open a PR (never merged here).
#
# Run by a scheduled job outside the app. Finishes within 55 minutes; log in
# /home/kirocrew/workspaces/hoard-monthly.log. Exit 0 also when nothing changed.
#
# Overridable env: HOARD_WT (worktree path), HOARD_LOG, HOARD_CACHE_DAYS.
set -uo pipefail

WT="${HOARD_WT:-/home/kirocrew/workspaces/hoard-wt-monthly}"
LOG="${HOARD_LOG:-/home/kirocrew/workspaces/hoard-monthly.log}"
CACHE_DAYS="${HOARD_CACHE_DAYS:-25}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MAIN_GIT_DIR="$(git -C "$SCRIPT_DIR" rev-parse --path-format=absolute --git-common-dir)"
BRANCH="catalog/auto-$(date +%Y%m)"

exec > >(tee -a "$LOG") 2>&1
echo "=== monthly catalog update $(date -u +%FT%TZ) ==="

export GIT_AUTHOR_NAME="Alvaro Garcia" GIT_AUTHOR_EMAIL="alvarogarciainfo@gmail.com"
export GIT_COMMITTER_NAME="Alvaro Garcia" GIT_COMMITTER_EMAIL="alvarogarciainfo@gmail.com"

git --git-dir="$MAIN_GIT_DIR" fetch -q origin main || { echo "fetch failed"; exit 1; }

# Dedicated throwaway worktree: created from origin/main or reset to it.
if [ -d "$WT/.git" ] || [ -f "$WT/.git" ]; then
  git -C "$WT" fetch -q origin main || exit 1
  git -C "$WT" checkout -q --detach origin/main || exit 1
  git -C "$WT" reset -q --hard origin/main || exit 1
  git -C "$WT" clean -qfd -e scripts/gen_catalog/.cache || exit 1
else
  git --git-dir="$MAIN_GIT_DIR" worktree add -q --detach "$WT" origin/main || exit 1
fi
cd "$WT" || exit 1

# Source files older than N days are refetched.
CACHE="scripts/gen_catalog/.cache"
mkdir -p "$CACHE"
find "$CACHE" -type f -mtime "+$CACHE_DAYS" -delete

BUILD_RC=0
timeout 3000 python3 -m scripts.gen_catalog.build --system all || BUILD_RC=$?
if [ -f scripts/gen_catalog/hardware.py ]; then
  timeout 300 python3 -m scripts.gen_catalog.hardware || BUILD_RC=$?
fi
[ "$BUILD_RC" -ne 0 ] && echo "WARNING: generator exited with $BUILD_RC (failed catalogs keep their previous file)"

if [ -z "$(git status --porcelain -- catalogs)" ]; then
  echo "no changes"
  exit 0
fi

# Per-catalog item deltas (manifest on origin/main vs regenerated manifest).
BODY="$(python3 - <<'PY'
import json, subprocess
old = json.loads(subprocess.check_output(["git", "show", "origin/main:catalogs/manifest.json"]))
new = json.load(open("catalogs/manifest.json"))
o = {c["id"]: c for c in old["catalogs"]}
n = {c["id"]: c for c in new["catalogs"]}
rows = []
for cid in sorted(set(o) | set(n)):
    a = o.get(cid, {}).get("item_count", 0)
    b = n.get(cid, {}).get("item_count", 0)
    same = o.get(cid, {}).get("checksum") == n.get(cid, {}).get("checksum")
    if not same:
        rows.append(f"| {cid} | {a} | {b} | {b - a:+d} |")
print("Regeneración mensual automática de catálogos (No-Intro, Redump, Wikipedia).\n")
print("| catálogo | antes | ahora | delta |\n|---|---:|---:|---:|")
print("\n".join(rows))
PY
)"
[ "$BUILD_RC" -ne 0 ] && BODY="$BODY"$'\n\n'"Aviso: el generador terminó con código $BUILD_RC; los catálogos que fallaron no se tocaron."

git checkout -q -B "$BRANCH" || exit 1
git add catalogs
git commit -q -m "chore(catalogs): regeneración mensual $(date +%Y-%m)" || exit 1
git push -u origin "$BRANCH" || { echo "push failed"; exit 1; }

if [ -n "$(gh pr list --head "$BRANCH" --state open --json number -q '.[0].number')" ]; then
  echo "PR for $BRANCH already open; branch updated"
else
  gh pr create --base main --head "$BRANCH" \
    --title "chore(catalogs): regeneración mensual $(date +%Y-%m)" --body "$BODY" || exit 1
fi
echo "done"
exit "$BUILD_RC"
