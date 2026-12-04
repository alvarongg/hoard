import { describe, expect, it } from "vitest";
import {
  CARD_ACTION,
  CARD_FOOTER,
  CARD_GRID,
  CARD_SHELL,
  CARD_TITLE,
  ITEM_CARD_GRID,
  PHOTO_GRID,
} from "./layout";

describe("layout tokens", () => {
  it.each([CARD_GRID, ITEM_CARD_GRID, PHOTO_GRID])("stretches rows evenly: %s", (grid) => {
    expect(grid).toContain("items-stretch");
    expect(grid).not.toContain("items-start");
  });

  it("uses more columns on wide screens", () => {
    expect(CARD_GRID).toContain("2xl:grid-cols-4");
    expect(ITEM_CARD_GRID).toContain("2xl:grid-cols-5");
  });

  it("makes cards full-height columns with a bottom-anchored footer", () => {
    expect(CARD_SHELL).toContain("h-full");
    expect(CARD_SHELL).toContain("flex-col");
    expect(CARD_FOOTER).toContain("mt-auto");
  });

  it("clamps titles to two lines", () => {
    expect(CARD_TITLE).toContain("line-clamp-2");
  });

  it("gives every action button the same height", () => {
    const heights = Object.values(CARD_ACTION).map((c) => /\bh-9\b/.test(c));
    expect(heights.every(Boolean)).toBe(true);
  });
});

import { HORIZONTAL_CARD_GRID, HORIZONTAL_CARD_OWNED, HORIZONTAL_CARD_WISHLIST } from "./layout";

describe("horizontal cards", () => {
  it("own and wishlist cards share size and padding classes", () => {
    const shared = ["h-full", "min-h-[10rem]", "gap-3", "p-3", "rounded-lg", "flex"];
    for (const token of shared) {
      expect(HORIZONTAL_CARD_OWNED.split(" ")).toContain(token);
      expect(HORIZONTAL_CARD_WISHLIST.split(" ")).toContain(token);
    }
  });

  it("uses one auto-fill column width for both grids", () => {
    expect(HORIZONTAL_CARD_GRID).toContain("auto-fill");
    expect(HORIZONTAL_CARD_GRID).toContain("items-stretch");
  });
});
