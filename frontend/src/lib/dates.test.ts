import { describe, expect, it } from "vitest";
import { monthGrid, toIsoDate } from "./dates";

describe("dates", () => {
  it("formats local dates as ISO", () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("builds a Monday-first grid of whole weeks", () => {
    const grid = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(grid[1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });
});
