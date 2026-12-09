import { describe, expect, it } from "vitest";
import { formatDateMedium } from "./format";

describe("formatDateMedium", () => {
  it("spells the month so day and month cannot be confused", () => {
    expect(formatDateMedium("2036-11-10", "en")).toMatch(/10 Nov 2036/);
  });

  it("returns a placeholder for empty values", () => {
    expect(formatDateMedium(null, "en")).not.toMatch(/\d/);
  });
});
