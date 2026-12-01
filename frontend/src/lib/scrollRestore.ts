import { useEffect } from "react";

const PREFIX = "hoard:scroll:";

/** Remember the scroll offset of a list URL right before navigating away. */
export function rememberScroll(href: string): void {
  try {
    sessionStorage.setItem(PREFIX + href, String(window.scrollY));
  } catch {
    // storage unavailable: scroll restoration is best effort
  }
}

/** Restore the remembered offset once the list has content (``ready``). */
export function useScrollRestore(href: string, ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    try {
      const saved = sessionStorage.getItem(PREFIX + href);
      if (saved !== null) {
        sessionStorage.removeItem(PREFIX + href);
        window.scrollTo(0, Number(saved));
      }
    } catch {
      // ignore
    }
  }, [href, ready]);
}
