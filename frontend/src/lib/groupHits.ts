import type { SearchHit } from "../types/dashboard";

/** Groups copies of the same edition inside one collection; copies are ordered by creation, then id. */
export function groupHits(hits: SearchHit[]): SearchHit[][] {
  const groups = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const key = hit.catalogItemId ? `${hit.collectionId}:${hit.catalogItemId}` : hit.id;
    const group = groups.get(key);
    if (group) group.push(hit);
    else groups.set(key, [hit]);
  }
  return [...groups.values()].map((group) =>
    [...group].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
  );
}
