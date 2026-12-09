import { describe, expect, it } from "vitest";
import { uniqueDayTicks } from "./D3LineChart";

describe("uniqueDayTicks", () => {
  it("keeps one tick per calendar day so axis labels never repeat", () => {
    const ticks = [
      new Date(2026, 11, 1, 0), new Date(2026, 11, 1, 12),
      new Date(2026, 11, 2, 0), new Date(2026, 11, 2, 12), new Date(2026, 11, 3, 0),
    ];
    expect(uniqueDayTicks(ticks)).toHaveLength(3);
  });
});
