import { describe, expect, it } from "vitest";
import { canConvert, compatibleUnits, convertQuantity, stepForUnit, unitGroup } from "./consumableUnits";

describe("consumableUnits", () => {
  it("steps by whole numbers for counted units and hundredths for measures", () => {
    expect(stepForUnit("u")).toBe("1");
    expect(stepForUnit("ml")).toBe("0.01");
    expect(stepForUnit("frasco")).toBe("any");
  });

  it("converts inside a family", () => {
    expect(convertQuantity(250, "ml", "l")).toBeCloseTo(0.25);
    expect(convertQuantity(2, "kg", "g")).toBe(2000);
    expect(convertQuantity(3, "g", "g")).toBe(3);
  });

  it("refuses to convert across families or between counted units", () => {
    expect(convertQuantity(1, "g", "ml")).toBeNull();
    expect(convertQuantity(1, "caja", "u")).toBeNull();
    expect(canConvert("foo", "g")).toBe(false);
  });

  it("offers only compatible units for a stock unit", () => {
    expect(compatibleUnits("l")).toEqual(["ml", "l"]);
    expect(compatibleUnits("u")).toEqual(["u"]);
    expect(compatibleUnits("frasco")).toEqual(["frasco"]);
    expect(unitGroup("cm")).toBe("length");
  });
});
