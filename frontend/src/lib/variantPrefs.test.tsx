import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { readVariantPrefs, useVariantPrefs } from "./variantPrefs";
import { toApiQuery, type SearchState } from "./catalogSearchState";

describe("variantPrefs", () => {
  beforeEach(() => localStorage.clear());

  it("groups variants by default", () => {
    expect(readVariantPrefs()).toEqual({ group: true, preferRegion: "", preferLanguage: "" });
  });

  it("persists the toggle and the preferred region/language", () => {
    const { result } = renderHook(() => useVariantPrefs());
    act(() => {
      result.current.setGroup(false);
      result.current.setPreferRegion(" JP ");
      result.current.setPreferLanguage("Ja");
    });
    expect(result.current.group).toBe(false);
    expect(readVariantPrefs()).toEqual({ group: false, preferRegion: "JP", preferLanguage: "Ja" });
    act(() => result.current.setGroup(true));
    expect(readVariantPrefs().group).toBe(true);
  });
});

describe("toApiQuery grouping", () => {
  const state = {
    q: "",
    multi: { kind: [], brand: [], region: [], country: [], platform: [], variation: [],
      publisher: [], developer: [], genre: [], language: [], label: [], format: [] },
    yearMin: null, yearMax: null, unlicensed: false, hasPhoto: null,
    priceMin: null, priceMax: null, sort: "title", page: 1,
  } as unknown as SearchState;

  it("adds group_variants and preferences only when grouping", () => {
    const on = new URLSearchParams(
      toApiQuery(state, { group: true, preferRegion: "JP", preferLanguage: "Ja" }),
    );
    expect(on.get("group_variants")).toBe("true");
    expect(on.get("prefer_region")).toBe("JP");
    expect(on.get("prefer_language")).toBe("Ja");
    expect(new URLSearchParams(toApiQuery(state)).has("group_variants")).toBe(false);
  });
});
