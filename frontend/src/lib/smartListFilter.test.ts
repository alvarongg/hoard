import { describe, it, expect } from "vitest";
import { emptyState, parseState, toApiParams, toParams } from "./collectionSearchState";
import { filterToState, stateToFilter } from "./smartListFilter";

describe("smartListFilter", () => {
  it("turns the 'no photo + no price' search into a filter and back", () => {
    const state = emptyState();
    state.hasPhotos = "false";
    state.hasPrice = "false";
    state.tags = ["rare"];
    state.facets.condition = ["mint"];
    state.ranges.paidMin = "5";

    const filter = stateToFilter(state);
    expect(filter).toMatchObject({
      hasPhotos: false,
      hasPrice: false,
      tags: ["rare"],
      conditions: ["mint"],
      paidMin: 5,
      toComplete: null,
    });

    const back = filterToState(filter);
    expect(back.hasPhotos).toBe("false");
    expect(back.hasPrice).toBe("false");
    expect(back.tags).toEqual(["rare"]);
    expect(back.facets.condition).toEqual(["mint"]);
    expect(back.ranges.paidMin).toBe("5");
  });

  it("falls back to the default sort for an unknown value", () => {
    const filter = { ...stateToFilter(emptyState()), sort: "bogus" };
    expect(filterToState(filter).sort).toBe("recent");
  });
});

describe("collectionSearchState tags and price", () => {
  it("round-trips has_price and tag through the query string", () => {
    const state = emptyState();
    state.hasPrice = "true";
    state.tags = ["a", "b"];
    const params = toParams(state);
    expect(params.get("has_price")).toBe("true");
    expect(params.getAll("tag")).toEqual(["a", "b"]);
    const parsed = parseState(params);
    expect(parsed.hasPrice).toBe("true");
    expect(parsed.tags).toEqual(["a", "b"]);
  });

  it("sends tags to the API", () => {
    const state = emptyState();
    state.tags = ["x"];
    expect(toApiParams(state).getAll("tag")).toEqual(["x"]);
  });
});
