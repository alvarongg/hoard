import { describe, expect, it } from "vitest";
import { intervalParts } from "./interval";

describe("intervalParts", () => {
  it("keeps short intervals in days", () => {
    expect(intervalParts(14)).toEqual({ unit: "days", count: 14 });
  });
  it("uses months from two months up", () => {
    expect(intervalParts(90)).toEqual({ unit: "months", count: 3 });
  });
  it("uses years for about a whole number of years", () => {
    expect(intervalParts(365)).toEqual({ unit: "years", count: 1 });
    expect(intervalParts(3600)).toEqual({ unit: "years", count: 10 });
  });
  it("uses months for the in-between values", () => {
    expect(intervalParts(540)).toEqual({ unit: "months", count: 18 });
  });
});
