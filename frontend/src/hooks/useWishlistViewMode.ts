import { useCallback, useState } from "react";
import { PHONE_QUERY } from "./useMediaQuery";

export type WishlistViewMode = "cards" | "list";
export const WISHLIST_VIEW_STORAGE_KEY = "hoard.wishlist.view";

/** No stored choice: the compact list on phones, cards elsewhere. */
function defaultMode(): WishlistViewMode {
  const phone = typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
  return phone ? "list" : "cards";
}

function readStored(): WishlistViewMode {
  try {
    const stored = localStorage.getItem(WISHLIST_VIEW_STORAGE_KEY);
    if (stored === "list" || stored === "cards") return stored;
    return defaultMode();
  } catch {
    return defaultMode();
  }
}

/** Cards / list choice, remembered in localStorage between visits. */
export function useWishlistViewMode(): [WishlistViewMode, (mode: WishlistViewMode) => void] {
  const [mode, setMode] = useState<WishlistViewMode>(readStored);
  const change = useCallback((next: WishlistViewMode) => {
    setMode(next);
    try {
      localStorage.setItem(WISHLIST_VIEW_STORAGE_KEY, next);
    } catch {
      /* storage unavailable: the choice is just not remembered */
    }
  }, []);
  return [mode, change];
}
