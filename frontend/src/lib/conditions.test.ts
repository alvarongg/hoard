import { describe, expect, it } from "vitest";
import {
  CONDITION_OPTIONS,
  CONTACT_METHOD_OPTIONS,
  PRICE_CONDITION_OPTIONS,
  normalizeCondition,
} from "./conditions";

describe("conditions", () => {
  it("lists the item enum in order from sealed to poor", () => {
    expect(CONDITION_OPTIONS.map((o) => o.value)).toEqual([
      "sealed", "mint", "near_mint", "excellent", "good", "fair", "poor",
    ]);
  });

  it("maps legacy wishlist values to the item enum", () => {
    expect(normalizeCondition("new")).toBe("sealed");
    expect(normalizeCondition("like_new")).toBe("mint");
    expect(normalizeCondition("Acceptable")).toBe("fair");
  });

  it("keeps current values and blanks", () => {
    expect(normalizeCondition("good")).toBe("good");
    expect(normalizeCondition(null)).toBe("");
    expect(normalizeCondition(undefined)).toBe("");
  });

  it("exposes the PriceCharting and contact vocabularies", () => {
    expect(PRICE_CONDITION_OPTIONS.map((o) => o.value)).toEqual([
      "new", "graded", "box_only", "cib", "loose", "manual_only",
    ]);
    expect(CONTACT_METHOD_OPTIONS.map((o) => o.value)).toEqual([
      "email", "phone", "message", "in_person",
    ]);
  });
});
