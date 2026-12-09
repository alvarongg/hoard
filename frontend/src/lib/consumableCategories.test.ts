import { describe, it, expect } from "vitest";
import { DEFAULT_CONSUMABLE_CATEGORIES } from "../types/consumable";
import { CATEGORY_META, categoryGroup, categoryIcon, totalCount } from "./consumableCategories";

describe("consumableCategories", () => {
  it("has metadata for every default category and keeps the legacy keys", () => {
    for (const key of DEFAULT_CONSUMABLE_CATEGORIES) expect(CATEGORY_META[key]).toBeDefined();
    for (const legacy of ["batteries", "rechargeable", "cleaning", "tools", "cloths", "other"]) {
      expect(DEFAULT_CONSUMABLE_CATEGORIES).toContain(legacy);
    }
  });

  it("falls back to a generic icon and the other group for custom categories", () => {
    expect(categoryIcon("my own")).toBe(categoryIcon("unknown-too"));
    expect(categoryIcon("my own")).not.toBe(categoryIcon("batteries"));
    expect(categoryGroup("my own")).toBe("other");
  });

  it("sums counts", () => {
    expect(totalCount({ tools: 2, glue: 3 })).toBe(5);
    expect(totalCount({})).toBe(0);
  });
});
