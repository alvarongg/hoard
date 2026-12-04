import { describe, expect, it } from "vitest";
import { flattenLocations, formatQuantity, hasMaterialShortage } from "./consumables";
import type { LocationNode } from "../types/location";
import type { MaintenanceMaterial } from "../types/maintenance";

const node = (id: string, name: string, children: LocationNode[] = []): LocationNode => ({
  id, parentId: null, name, kind: null, notes: null, sortOrder: 0, itemCount: 0, totalItemCount: 0, children,
});

const material = (shortage: boolean): MaintenanceMaterial => ({
  consumableId: "c", name: "n", unit: "u", quantity: 1, available: 0, shortage, consumableDeleted: false,
});

describe("consumables helpers", () => {
  it("formats quantities without float noise", () => {
    expect(formatQuantity(2.5, "en")).toBe("2.5");
    expect(formatQuantity(0.1 + 0.2, "en")).toBe("0.3");
    expect(formatQuantity(3, "en")).toBe("3");
  });

  it("flattens the location tree into full paths", () => {
    const tree = [node("1", "House", [node("2", "Office", [node("3", "Shelf")])])];
    expect(flattenLocations(tree).map((o) => o.label)).toEqual([
      "House",
      "House > Office",
      "House > Office > Shelf",
    ]);
  });

  it("detects a shortage among the materials", () => {
    expect(hasMaterialShortage([material(false), material(true)])).toBe(true);
    expect(hasMaterialShortage([material(false)])).toBe(false);
    expect(hasMaterialShortage(undefined)).toBe(false);
  });
});
