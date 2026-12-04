import { describe, expect, it } from "vitest";
import { groupRegionalVariants } from "./regionalVariants";
import type { RegionalVariant } from "../types/catalogSearch";

const v = (id: string, over: Partial<RegionalVariant> = {}): RegionalVariant => ({
  id, isCurrent: false, title: "Dino Crisis", region: "PAL", country: null, language: null,
  releaseDate: null, barcode: null, sku: null, publisher: null, coverImageUrl: null,
  pricechartingUrl: null, ...over,
});

describe("groupRegionalVariants", () => {
  it("collapses variants identical in every field and counts them", () => {
    const groups = groupRegionalVariants([v("a"), v("b"), v("c")]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(3);
    expect(groups[0]?.label).toBe("PAL");
  });

  it("adds year, SKU and barcode hints only when labels collide", () => {
    const groups = groupRegionalVariants([
      v("a", { releaseDate: "2000-01-01", barcode: "111" }),
      v("b", { region: "NA" }),
      v("c", { releaseDate: "2002-01-01", barcode: "222" }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["PAL · 2000 · 111", "NA", "PAL · 2002 · 222"]);
  });

  it("prefers the current variant as the group representative", () => {
    const groups = groupRegionalVariants([v("a"), v("b", { isCurrent: true })]);
    expect(groups[0]?.variant.id).toBe("b");
  });
});
