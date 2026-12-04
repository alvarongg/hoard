import { describe, expect, it } from "vitest";
import type { CollectionItem } from "../types/item";
import { groupCopies } from "./copyGroups";

const item = (id: string, catalogItemId: string) => ({ id, catalogItemId }) as CollectionItem;

describe("groupCopies", () => {
  it("groups copies of the same edition keeping first-appearance order", () => {
    const groups = groupCopies([item("1", "a"), item("2", "b"), item("3", "a")]);
    expect(groups.map((g) => g.catalogItemId)).toEqual(["a", "b"]);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(["1", "3"]);
  });

  it("returns an empty list for no items", () => {
    expect(groupCopies([])).toEqual([]);
  });
});
