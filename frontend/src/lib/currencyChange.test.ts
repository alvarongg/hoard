import { describe, expect, it } from "vitest";
import { canConvert, convertBetween } from "./currencyChange";

describe("currencyChange", () => {
  it("converts ARS to USD and back with the rate", () => {
    expect(convertBetween(95000, "ARS", "USD", 1680)).toBe(56.55);
    expect(convertBetween(50, "USD", "ARS", 1000)).toBe(50000);
  });

  it("cannot convert pairs other than USD/ARS or without a rate", () => {
    expect(canConvert("EUR", "USD", 1000)).toBe(false);
    expect(canConvert("ARS", "USD", null)).toBe(false);
    expect(convertBetween(10, "EUR", "JPY", 1000)).toBeNull();
  });
});
