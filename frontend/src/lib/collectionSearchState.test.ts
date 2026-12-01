import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  emptyState,
  parseState,
  toApiParams,
  toParams,
} from "./collectionSearchState";

describe("collectionSearchState", () => {
  it("round-trips every filter through the URL", () => {
    const s = emptyState();
    s.q = "tetris";
    s.facets.platform = ["GB", "NES"];
    s.facets.collection = ["c1"];
    s.ranges.yearMin = "1985";
    s.ranges.valueMax = "100";
    s.ranges.acquiredFrom = "2026-01-01";
    s.toImprove = true;
    s.hasPhotos = "false";
    s.sort = "value";
    s.page = 3;
    s.view = "list";
    const back = parseState(new URLSearchParams(toParams(s).toString()));
    expect(back).toEqual(s);
  });

  it("omits defaults so URLs stay short", () => {
    expect(toParams(emptyState()).toString()).toBe("");
  });

  it("ignores unknown sorts and bad pages", () => {
    const s = parseState(new URLSearchParams("sort=nope&page=-4&has_photos=maybe"));
    expect(s.sort).toBe("recent");
    expect(s.page).toBe(1);
    expect(s.hasPhotos).toBe("");
  });

  it("scopes the API call to one collection and adds paging", () => {
    const s = emptyState();
    s.facets.collection = ["other"];
    const sp = toApiParams(s, "c9");
    expect(sp.getAll("collection")).toEqual(["c9"]);
    expect(sp.get("page_size")).toBe("24");
    expect(sp.get("sort")).toBe("recent");
    expect(sp.has("view")).toBe(false);
  });

  it("counts active filters", () => {
    const s = emptyState();
    expect(activeFilterCount(s)).toBe(0);
    s.facets.kind = ["videogame"];
    s.ranges.paidMin = "5";
    s.toComplete = true;
    expect(activeFilterCount(s)).toBe(3);
  });
});
