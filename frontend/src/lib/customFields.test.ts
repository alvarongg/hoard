import { describe, it, expect } from "vitest";
import { cleanValues, customKey, displayValue, valueOf } from "./customFields";
import type { FieldSchema } from "../types/fieldSchema";

const field = (over: Partial<FieldSchema> = {}): FieldSchema => ({
  id: "f1",
  subCategoryId: "s1",
  fieldName: "serial_no",
  fieldLabel: "Serial",
  fieldType: "text",
  fieldOptions: null,
  isRequired: false,
  isSearchable: true,
  defaultValue: null,
  helpText: null,
  sortOrder: 0,
  ...over,
});

describe("customFields", () => {
  it("camelCases the stored key like the API client does", () => {
    expect(customKey("serial_no")).toBe("serialNo");
    expect(customKey("year")).toBe("year");
  });

  it("reads a value by the camelCased key", () => {
    expect(valueOf({ serialNo: "A1" }, field())).toBe("A1");
    expect(valueOf(null, field())).toBeUndefined();
  });

  it("shows booleans with the given labels and hides blanks", () => {
    const labels = { yes: "Yes", no: "No" };
    expect(displayValue(true, field({ fieldType: "boolean" }), labels)).toBe("Yes");
    expect(displayValue(false, field({ fieldType: "boolean" }), labels)).toBe("No");
    expect(displayValue("", field(), labels)).toBeNull();
    expect(displayValue(42, field({ fieldType: "number" }), labels)).toBe("42");
  });

  it("drops blank entries but keeps false and zero", () => {
    expect(cleanValues({ a: "", b: null, c: undefined, d: false, e: 0, f: "x" })).toEqual({
      d: false,
      e: 0,
      f: "x",
    });
  });
});
