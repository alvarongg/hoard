import { useCallback, useState } from "react";

export type WishlistViewMode = "cards" | "list";
export const WISHLIST_VIEW_STORAGE_KEY = "hoard.wishlist.view";

function readStored(): WishlistViewMode {
  try {
    return localStorage.getItem(WISHLIST_VIEW_STORAGE_KEY) === "list" ? "list" : "cards";
  } catch {
    return "cards";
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
