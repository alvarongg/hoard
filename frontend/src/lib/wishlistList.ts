import type { Urgency, WishlistItem } from "../types/wishlist";

export type WishlistSortKey = "title" | "priority" | "urgency" | "maxPrice" | "bestPrice" | "lastRead";
export type SortDirection = "asc" | "desc";

/** Rank of each urgency: 0 is the most urgent (so ascending = most urgent first). */
const URGENCY_RANK: Record<Urgency, number> = { critical: 0, high: 1, medium: 2, low: 3 };

const text = (value: string | null | undefined): string => (value ?? "").toLowerCase();

/** Matches title, notes, search notes, tags and the category path against ``query``. */
export function matchesSearch(item: WishlistItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const origin = item.origin;
  const haystack = [
    item.catalogTitle,
    item.notes,
    item.searchNotes,
    ...(item.tags ?? []),
    origin?.category,
    origin?.subCategory,
    origin?.platform,
    origin?.region,
    origin?.language,
  ]
    .map(text)
    .join("\n");
  return needle.split(/\s+/).every((word) => haystack.includes(word));
}

function sortValue(item: WishlistItem, key: WishlistSortKey): string | number | null {
  switch (key) {
    case "title":
      return text(item.catalogTitle);
    case "priority":
      return item.priority;
    case "urgency":
      return URGENCY_RANK[item.urgency] ?? null;
    case "maxPrice":
      return item.maxPrice;
    case "bestPrice":
      return item.bestOffer ? Number(item.bestOffer.price) : null;
    case "lastRead":
      return item.lastReadAt ? Date.parse(item.lastReadAt) : null;
  }
}

/** Stable sort; rows without a value for the key always go last whatever the direction. */
export function sortWishlist(
  items: WishlistItem[],
  key: WishlistSortKey,
  direction: SortDirection,
): WishlistItem[] {
  const sign = direction === "asc" ? 1 : -1;
  return items
    .map((item, index) => ({ item, index, value: sortValue(item, key) }))
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      const order =
        typeof a.value === "string" && typeof b.value === "string"
          ? a.value.localeCompare(b.value)
          : Number(a.value) - Number(b.value);
      return order === 0 ? a.index - b.index : order * sign;
    })
    .map((row) => row.item);
}
