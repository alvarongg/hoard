import { useEffect, useRef, type RefObject } from "react";

/** On client-side navigation: scroll to top and move focus to the main landmark (skips first render). */
export function useRouteChangeEffects(
  routeKey: string,
  mainRef: RefObject<HTMLElement | null>,
): void {
  const previous = useRef(routeKey);

  useEffect(() => {
    if (previous.current === routeKey) return;
    previous.current = routeKey;
    if (typeof window.scrollTo === "function")
      window.scrollTo({ top: 0, left: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [routeKey, mainRef]);
}
