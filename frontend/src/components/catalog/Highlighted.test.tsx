import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Highlighted } from "./Highlighted";
import { parseSearchState, toApiQuery, toUrlParams } from "../../lib/catalogSearchState";

describe("Highlighted", () => {
  it("wraps matching ranges in mark elements", () => {
    const { container } = render(<Highlighted text="Pokémon Red" ranges={[[0, 7]]} />);
    expect(container.querySelector("mark")?.textContent).toBe("Pokémon");
    expect(container.textContent).toBe("Pokémon Red");
  });

  it("renders plain text without ranges", () => {
    const { container } = render(<Highlighted text="Tetris" />);
    expect(container.querySelector("mark")).toBeNull();
  });
});

describe("catalog search state with photo and price filters", () => {
  it("round-trips photo and price through the URL", () => {
    const state = parseSearchState(new URLSearchParams("q=zelda&photo=1&pmin=5&pmax=40"));
    expect(state).toMatchObject({ hasPhoto: true, priceMin: 5, priceMax: 40, sort: "relevance" });
    expect(toUrlParams(state).toString()).toBe("q=zelda&photo=1&pmin=5&pmax=40");
  });

  it("sends the filters to the API with snake_case names", () => {
    const state = parseSearchState(new URLSearchParams("photo=0&pmin=1"));
    const query = new URLSearchParams(toApiQuery(state, { facets: false }));
    expect(query.get("has_photo")).toBe("false");
    expect(query.get("price_min")).toBe("1");
    expect(query.get("sort")).toBe("title");
  });
});
