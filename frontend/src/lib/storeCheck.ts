import type { SearchHit } from "../types/dashboard";
import type { WishlistItem } from "../types/wishlist";

/** Minimum characters before the in-store check queries anything. */
export const STORE_CHECK_MIN_CHARS = 2;
/** Debounce (ms) between typing and the check. */
export const STORE_CHECK_DEBOUNCE_MS = 300;
/** Entries listed under the verdict. */
export const STORE_CHECK_MAX_LISTED = 3;

export type StoreVerdictKind = "owned" | "wanted" | "none" | "unknown";

export interface StoreVerdict {
  kind: StoreVerdictKind;
  owned: SearchHit[];
  wanted: WishlistItem[];
}

/**
 * "Do I have it?": owned copies win over a wishlist entry. When the owned
 * search could not run (`ownedAvailable` false) and nothing was found, the
 * answer is "unknown": it must never claim the item is not in the user's lists.
 */
export function computeVerdict(
  owned: SearchHit[] | undefined,
  wanted: WishlistItem[],
  ownedAvailable: boolean,
): StoreVerdict {
  const ownedHits = owned ?? [];
  if (ownedHits.length > 0) return { kind: "owned", owned: ownedHits, wanted };
  if (wanted.length > 0) return { kind: "wanted", owned: ownedHits, wanted };
  return { kind: ownedAvailable ? "none" : "unknown", owned: ownedHits, wanted };
}
