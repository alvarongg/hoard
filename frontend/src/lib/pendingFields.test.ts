import { describe, expect, it } from "vitest";

import { currentValueOf, ownedItemTarget, pendingTarget } from "./pendingFields";
import type { Pending } from "../types/collectorWorkflow";

const base: Pending = {
  id: "p",
  entityType: "catalog_item",
  entityId: "i1",
  missingFields: ["release_date"],
  status: "open",
  createdAt: "",
  entity: { exists: true, catalogId: "c1", currentValues: { releaseDate: "2020-01-01" } },
};

describe("pendingFields", () => {
  it("links a catalog item to its sheet focused on the missing field", () => {
    expect(pendingTarget(base)).toBe("/catalogs/c1/items/i1?focus=release_date");
  });

  it("returns no link when the entity is gone", () => {
    expect(pendingTarget({ ...base, entity: { exists: false, currentValues: {} } })).toBeNull();
  });

  it("links a collection item to the general tab", () => {
    const p: Pending = {
      ...base,
      entityType: "collection_item",
      entity: { exists: true, collectionId: "col", currentValues: {} },
    };
    expect(pendingTarget(p)).toBe("/collections/col/items/i1?tab=general&focus=release_date");
  });

  it("has no owned-item link without an owner", () => {
    expect(ownedItemTarget(base)).toBeNull();
  });

  it("reads current values by camelCased key", () => {
    expect(currentValueOf(base, "release_date")).toBe("2020-01-01");
  });
});
