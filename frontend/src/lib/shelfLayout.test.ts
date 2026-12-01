import { describe, expect, it } from "vitest";
import {
  HEADER_ROW_HEIGHT,
  TILE_GAP,
  buildRows,
  columnsFor,
  visibleWindow,
} from "./shelfLayout";
import type { ShelfEntry } from "../types/shelf";

function entry(id: number, group: string | null = null): ShelfEntry {
  return {
    id: String(id), title: `T${id}`, platform: null, kind: null, year: null,
    condition: null, location: null, coverUrl: null, photoPath: null, group,
  };
}

describe("shelfLayout", () => {
  it("computes at least one column and fits tiles with gaps", () => {
    expect(columnsFor(0, 100)).toBe(1);
    expect(columnsFor(1000, 100)).toBe(Math.floor((1000 + TILE_GAP) / (100 + TILE_GAP)));
  });

  it("chunks entries into rows of the column count", () => {
    const rows = buildRows(Array.from({ length: 7 }, (_, i) => entry(i)), 3, false);
    expect(rows.map((r) => (r.kind === "items" ? r.entries.length : 0))).toEqual([3, 3, 1]);
  });

  it("starts a header and a new row at every group change", () => {
    const rows = buildRows([entry(1, "A"), entry(2, "A"), entry(3, "B")], 5, true);
    expect(rows.map((r) => r.kind)).toEqual(["header", "items", "header", "items"]);
  });

  it("renders only a small window for thousands of items", () => {
    const rows = buildRows(Array.from({ length: 5000 }, (_, i) => entry(i)), 10, false);
    const win = visibleWindow(rows, 200, 10_000, 800);
    expect(rows).toHaveLength(500);
    expect(win.end - win.start).toBeLessThan(20);
    expect(win.totalHeight).toBe(500 * (200 + TILE_GAP));
  });

  it("includes header height in the total", () => {
    const rows = buildRows([entry(1, "A")], 3, true);
    expect(visibleWindow(rows, 100, 0, 500).totalHeight).toBe(HEADER_ROW_HEIGHT + 100 + TILE_GAP);
  });

  it("handles an empty list", () => {
    const win = visibleWindow([], 100, 0, 500);
    expect(win).toMatchObject({ start: 0, end: 0, totalHeight: 0 });
  });
});
