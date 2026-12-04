import { describe, expect, it } from "vitest";
import { formatPercent, percentTrend } from "./formatPercent";

describe("formatPercent", () => {
  it("formats with sign and one decimal", () => {
    expect(formatPercent("12.5", "en")).toBe("+12.5%");
    expect(formatPercent(-3, "en")).toBe("-3.0%");
    expect(formatPercent("0", "en")).toBe("0.0%");
  });

  it("uses the locale decimal separator", () => {
    expect(formatPercent("48.24", "es")).toMatch(/^\+48,2\s?%$/);
  });

  it("returns null for unknown values", () => {
    expect(formatPercent(null)).toBeNull();
    expect(formatPercent("")).toBeNull();
    expect(formatPercent("abc")).toBeNull();
  });

  it("derives the trend", () => {
    expect(percentTrend("5")).toBe("up");
    expect(percentTrend("-5")).toBe("down");
    expect(percentTrend("0.01")).toBe("flat");
    expect(percentTrend(null)).toBeNull();
  });
});
