import { useCallback, useEffect, useState } from "react";

/**
 * Tracks the rendered height (px) of an element with a ResizeObserver.
 * Returns a callback ref to attach and the last measured height (0 until measured).
 */
export function useElementHeight<T extends HTMLElement>(): [(node: T | null) => void, number] {
  const [node, setNode] = useState<T | null>(null);
  const [height, setHeight] = useState(0);
  const ref = useCallback((element: T | null) => setNode(element), []);

  useEffect(() => {
    if (!node) return;
    setHeight(node.getBoundingClientRect().height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const first = entries[0];
      if (first) setHeight(first.target.getBoundingClientRect().height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [ref, height];
}
