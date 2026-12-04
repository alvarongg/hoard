import { describe, expect, it } from "vitest";
import { DEFAULT_ITEM_TAB, ITEM_TABS, parseItemTab } from "./itemTabs";

describe("parseItemTab", () => {
  it("returns every known tab id unchanged", () => {
    for (const id of ITEM_TABS) expect(parseItemTab(id)).toBe(id);
  });

  it("falls back to the default tab for missing or unknown values", () => {
    expect(parseItemTab(null)).toBe(DEFAULT_ITEM_TAB);
    expect(parseItemTab(undefined)).toBe(DEFAULT_ITEM_TAB);
    expect(parseItemTab("nope")).toBe(DEFAULT_ITEM_TAB);
  });
});
