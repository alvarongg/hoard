import { describe, it, expect } from "vitest";
import { convertAmount, pctChange, rateOn } from "./money";
import type { FxPoint } from "../types/fx";

const series: FxPoint[] = [
  { date: "2026-01-01", buy: 1000, sell: 1100 },
  { date: "2026-06-01", buy: 1200, sell: 1300 },
  { date: "2026-09-01", buy: null, sell: 1500 },
];

describe("money helpers", () => {
  it("rateOn picks the closest earlier day, else the first known", () => {
    expect(rateOn(series, "2026-03-10", "sell")).toBe(1100);
    expect(rateOn(series, "2026-06-01", "buy")).toBe(1200);
    expect(rateOn(series, "2025-01-01", "sell")).toBe(1100);
    expect(rateOn(series, "2026-12-01", "buy")).toBe(1200); // last day has no buy -> earlier
    expect(rateOn([], "2026-01-01", "sell")).toBeNull();
  });

  it("converts USD and ARS using the rate of the price date", () => {
    expect(convertAmount(10, "USD", "2026-03-10", series, "sell")).toEqual({
      usd: 10, ars: 11000, rate: 1100,
    });
    const ars = convertAmount(1300, "ARS", "2026-07-01", series, "sell");
    expect(ars.usd).toBe(1);
    expect(convertAmount(5, "EUR", "2026-07-01", series, "sell")).toMatchObject({
      usd: null, ars: null,
    });
  });

  it("pctChange handles a zero base", () => {
    expect(pctChange(100, 150)).toBe(50);
    expect(pctChange(0, 5)).toBeNull();
  });
});
