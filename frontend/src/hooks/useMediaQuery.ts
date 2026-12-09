import { useEffect, useState } from "react";

/** Tailwind `sm` breakpoint: below it the layout is the phone layout. */
export const PHONE_QUERY = "(max-width: 639.98px)";

function read(query: string): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(query).matches
    : false;
}

/** Reactive `matchMedia`; false when the API is unavailable. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => read(query));

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent): void => setMatches(event.matches);
    setMatches(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

/** True on phone-sized viewports (< 640px). */
export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY);
}
