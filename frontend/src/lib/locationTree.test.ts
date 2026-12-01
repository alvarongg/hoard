import { describe, expect, it } from "vitest";
import { descendantIds, flattenLocations, parseIdList } from "./locationTree";
import type { LocationNode } from "../types/location";

const node = (id: string, name: string, children: LocationNode[] = []): LocationNode => ({
  id, parentId: null, name, kind: null, notes: null, sortOrder: 0,
  itemCount: 0, totalItemCount: 0, children,
});

const tree = [node("a", "Casa", [node("b", "Sala", [node("c", "Caja")])]), node("d", "Garage")];

describe("locationTree", () => {
  it("flattens with full path labels and depth", () => {
    const flat = flattenLocations(tree);
    expect(flat.map((o) => o.label)).toEqual(["Casa", "Casa > Sala", "Casa > Sala > Caja", "Garage"]);
    expect(flat.map((o) => o.depth)).toEqual([0, 1, 2, 0]);
  });

  it("collects a node and its descendants", () => {
    expect([...descendantIds(tree, "b")].sort()).toEqual(["b", "c"]);
    expect(descendantIds(tree, "zzz").size).toBe(0);
  });

  it("parses comma separated id lists", () => {
    expect(parseIdList("a, b,,c")).toEqual(["a", "b", "c"]);
    expect(parseIdList(null)).toEqual([]);
  });
});
