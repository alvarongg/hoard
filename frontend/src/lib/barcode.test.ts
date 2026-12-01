import { describe, expect, it } from "vitest";

import { normalizeBarcode } from "./barcode";

describe("normalizeBarcode", () => {
  it("strips separators from an EAN-13", () => {
    expect(normalizeBarcode(" 4006381-333931 ")).toBe("4006381333931");
  });

  it("promotes UPC-A to EAN-13", () => {
    expect(normalizeBarcode("045496830434")).toBe("0045496830434");
  });

  it("converts a valid ISBN-10 to ISBN-13", () => {
    expect(normalizeBarcode("0-306-40615-2")).toBe("9780306406157");
  });

  it.each([null, undefined, "", "abc", "123", "030640615X"])(
    "rejects %s",
    (value) => {
      expect(normalizeBarcode(value as string | null | undefined)).toBeNull();
    },
  );
});
