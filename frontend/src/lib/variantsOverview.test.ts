import { describe, expect, it } from "vitest";
import { groupVariants, mergeVariants, visibleColumns } from "./variantsOverview";
import type { CatalogSearchCard, RegionalVariant } from "../types/catalogSearch";

const reg = (id: string, over: Partial<RegionalVariant> = {}): RegionalVariant => ({
  id, isCurrent: false, title: "Dino Crisis", region: "PAL", country: null, language: null,
  releaseDate: null, barcode: null, sku: null, publisher: null, coverImageUrl: null,
  pricechartingUrl: null, ...over,
});
const card = (id: string, over: Partial<CatalogSearchCard> = {}): CatalogSearchCard => ({
  id, title: "Dino Crisis", subtitle: null, catalogId: "c1", catalogName: "PS", kind: null,
  brand: null, platform: null, region: "PAL", country: null, language: null, variation: null,
  releaseYear: null, coverUrl: null, coverLocalUrl: null, imageCount: 0, ...over,
} as CatalogSearchCard);

describe("variantsOverview", () => {
  it("counts every item once even when both sources list it", () => {
    const merged = mergeVariants([reg("a"), reg("b")], [card("b"), card("c", { region: "JP" })], "a");
    expect(merged.map((m) => m.id).sort()).toEqual(["a", "b", "c"]);
    expect(merged.find((m) => m.id === "a")?.isCurrent).toBe(true);
  });

  it("group counts add up to the number of items", () => {
    const merged = mergeVariants(
      [reg("a"), reg("b"), reg("c"), reg("d", { region: "NA" }), reg("e", { region: "NA", releaseDate: "2000-01-01" })],
      [], "a",
    );
    const groups = groupVariants(merged);
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(5);
    expect(groups.find((g) => g.label === "PAL")?.count).toBe(3);
  });

  it("adds hints only when labels collide", () => {
    const groups = groupVariants(mergeVariants(
      [reg("a", { region: "NA" }), reg("b", { region: "NA", releaseDate: "2001-05-05" }), reg("c", { region: "JP" })],
      [], "a",
    ));
    expect(groups.map((g) => g.label)).toEqual(["NA", "NA · 2001", "JP"]);
  });

  it("uses the cover of the first member that has one", () => {
    const groups = groupVariants(mergeVariants(
      [reg("a"), reg("b", { coverImageUrl: "http://x/b.jpg" })], [], "z",
    ));
    expect(groups[0]?.coverEntry?.id).toBe("b");
  });

  it("prefers the current item as representative", () => {
    const groups = groupVariants(mergeVariants([reg("a"), reg("b")], [], "b"));
    expect(groups[0]?.representative.id).toBe("b");
  });
});

describe("visibleColumns", () => {
  // Anonymised shape of the real Dino Crisis item: only region is filled in production.
  const dino = ["PAL", "NA", "JP", "PAL"].map((region, i) => reg(`d${i}`, { region }));

  it("hides language, year and code when no variant has them", () => {
    const cols = visibleColumns(groupVariants(mergeVariants(dino, [], "d0")));
    expect(cols).toEqual({ language: false, year: false, code: false });
  });

  it("shows only the columns that have data in some row", () => {
    const rows = [...dino, reg("x", { region: "JP", barcode: "4974365", releaseDate: "2000-07-20" })];
    const cols = visibleColumns(groupVariants(mergeVariants(rows, [], "d0")));
    expect(cols).toEqual({ language: false, year: true, code: true });
  });

  it("treats country alone as language-column data", () => {
    const cols = visibleColumns(groupVariants(mergeVariants([reg("a"), reg("b", { country: "ES" })], [], "a")));
    expect(cols.language).toBe(true);
  });
});
