import type { CollectionItem } from "../types/item";

export interface CopyGroup {
  catalogItemId: string;
  items: CollectionItem[];
}

/** Groups copies of the same catalog edition, keeping the order of first appearance. */
export function groupCopies(items: CollectionItem[]): CopyGroup[] {
  const groups = new Map<string, CopyGroup>();
  for (const item of items) {
    const group = groups.get(item.catalogItemId);
    if (group) group.items.push(item);
    else groups.set(item.catalogItemId, { catalogItemId: item.catalogItemId, items: [item] });
  }
  return [...groups.values()];
}
