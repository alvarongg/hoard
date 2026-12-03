import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { useIsPhone } from "./useMediaQuery";
import { useWishlistViewMode, WISHLIST_VIEW_STORAGE_KEY } from "./useWishlistViewMode";

type Listener = (e: MediaQueryListEvent) => void;

function mockMatchMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia;
  return listeners;
}

afterEach(() => {
  localStorage.clear();
  // @ts-expect-error restore jsdom default (no matchMedia)
  delete window.matchMedia;
});

describe("useIsPhone", () => {
  it("is true when the phone query matches and reacts to changes", () => {
    const listeners = mockMatchMedia(true);
    const { result } = renderHook(() => useIsPhone());
    expect(result.current).toBe(true);
    act(() => listeners.forEach((l) => l({ matches: false } as MediaQueryListEvent)));
    expect(result.current).toBe(false);
  });

  it("is false when matchMedia is unavailable", () => {
    expect(renderHook(() => useIsPhone()).result.current).toBe(false);
  });
});

describe("useWishlistViewMode default", () => {
  it("defaults to the compact list on phones", () => {
    mockMatchMedia(true);
    expect(renderHook(() => useWishlistViewMode()).result.current[0]).toBe("list");
  });

  it("defaults to cards on larger screens", () => {
    mockMatchMedia(false);
    expect(renderHook(() => useWishlistViewMode()).result.current[0]).toBe("cards");
  });

  it("keeps a stored choice over the phone default", () => {
    mockMatchMedia(true);
    localStorage.setItem(WISHLIST_VIEW_STORAGE_KEY, "cards");
    expect(renderHook(() => useWishlistViewMode()).result.current[0]).toBe("cards");
  });
});
