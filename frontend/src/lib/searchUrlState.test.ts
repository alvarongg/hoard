import { describe, expect, it } from "vitest";
import { countActiveFilters, filtersFromParams, filtersToParams } from "./searchUrlState";

describe("searchUrlState", () => {
  it("reads q and numeric filters from the URL", () => {
    const filters = filtersFromParams(new URLSearchParams("q=zelda&yearMin=1990&brand=Nintendo"));
    expect(filters).toEqual({ q: "zelda", yearMin: 1990, brand: "Nintendo" });
  });

  it("ignores invalid numbers and unknown keys", () => {
    expect(filtersFromParams(new URLSearchParams("yearMin=abc&foo=bar"))).toEqual({});
  });

  it("round-trips filters through the query string", () => {
    const filters = { q: "mario", yearMax: 2000, region: "PAL" };
    expect(filtersFromParams(filtersToParams(filters))).toEqual(filters);
  });

  it("skips empty values when serializing", () => {
    expect(filtersToParams({ q: "", brand: undefined }).toString()).toBe("");
  });

  it("counts active filters without the query", () => {
    expect(countActiveFilters({ q: "x", brand: "a", yearMin: 1 })).toBe(2);
  });
});
