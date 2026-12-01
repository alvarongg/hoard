import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  facetsFor,
  parseSearchState,
  showCountry,
  showRegion,
  toApiQuery,
  toUrlParams,
} from "./catalogSearchState";

describe("catalogSearchState", () => {
  it("round-trips the URL query (back navigation restores everything)", () => {
    const url = "q=zelda&kind=videogame&kind=console&region=PAL&ymin=1990&ymax=1999&unlicensed=1&sort=year_desc&page=3";
    const state = parseSearchState(new URLSearchParams(url));
    expect(state.multi.kind).toEqual(["videogame", "console"]);
    expect(state.page).toBe(3);
    expect(toUrlParams(state).toString()).toBe(url);
  });

  it("omits defaults and ignores garbage", () => {
    const state = parseSearchState(new URLSearchParams("sort=nope&page=-4&ymin=abc"));
    expect(state.sort).toBe("title");
    expect(state.page).toBe(1);
    expect(state.yearMin).toBeNull();
    expect(toUrlParams(state).toString()).toBe("");
  });

  it("builds the API query with paging and facets", () => {
    const state = parseSearchState(new URLSearchParams("q=a&kind=book&page=2&ymin=1900"));
    const api = new URLSearchParams(toApiQuery(state));
    expect(api.get("skip")).toBe("48");
    expect(api.get("year_min")).toBe("1900");
    expect(api.getAll("kind")).toEqual(["book"]);
    expect(api.get("facets")).toContain("publisher");
  });

  it("adapts region/country to the selected kinds", () => {
    expect(showRegion([])).toBe(true);
    expect(showCountry([])).toBe(true);
    expect(showRegion(["book"])).toBe(false);
    expect(showCountry(["book"])).toBe(true);
    expect(showCountry(["videogame"])).toBe(false);
    expect(showRegion(["videogame", "music_cd"])).toBe(true);
    expect(showCountry(["videogame", "music_cd"])).toBe(true);
  });

  it("requests kind-specific facets for a single kind and catalog facets inside a catalog", () => {
    const st = (q: string) => parseSearchState(new URLSearchParams(q));
    expect(facetsFor(st("kind=videogame"), undefined)).toContain("platform");
    expect(facetsFor(st("kind=music_vinyl"), undefined)).toEqual(
      expect.arrayContaining(["label", "format"]),
    );
    expect(facetsFor(st(""), "cat")).toEqual(
      expect.arrayContaining(["platform", "variation", "genre", "publisher", "developer", "unlicensed"]),
    );
  });

  it("counts active filters", () => {
    expect(activeFilterCount(parseSearchState(new URLSearchParams("kind=a&kind=b&ymin=1")))).toBe(3);
  });
});
