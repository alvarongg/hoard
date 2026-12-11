import { describe, it, expect } from "vitest";
import { NAV_TREE, activeGroupId, groupHasActive, visibleNavTree } from "./navTree";

describe("navTree", () => {
  it("defines the six approved groups in order", () => {
    expect(NAV_TREE.map((g) => g.id)).toEqual(["overview", "wishlist", "collection", "explore", "care", "system"]);
  });

  it("makes wishlist a direct link", () => {
    const wishlist = NAV_TREE.find((g) => g.id === "wishlist");
    expect(wishlist?.to).toBe("/wishlist");
  });

  it("hides admin-only items from non-admins", () => {
    const ids = (admin: boolean) => visibleNavTree(admin).flatMap((g) => g.children.map((c) => c.id));
    expect(ids(false)).not.toContain("users");
    expect(ids(true)).toContain("users");
  });

  it.each([
    ["/", "overview"],
    ["/stats", "overview"],
    ["/collections/abc/items/1", "collection"],
    ["/audits/7", "collection"],
    ["/catalogs/5", "explore"],
    ["/catalogs/manage", "system"],
    ["/settings/account", "system"],
    ["/settings/users", "system"],
    ["/import", "system"],
    ["/loans", "care"],
  ])("maps %s to group %s", (path, group) => {
    expect(activeGroupId(NAV_TREE, path)).toBe(group);
  });

  it("activates exactly one system item per settings route", () => {
    const system = NAV_TREE.find((g) => g.id === "system");
    const active = (p: string) => system?.children.filter((c) => c.isActive(p)).map((c) => c.id);
    expect(active("/settings/fx")).toEqual(["settings"]);
    expect(active("/settings/data")).toEqual(["data"]);
    expect(active("/settings/backups")).toEqual(["data"]);
    expect(active("/settings/users")).toEqual(["users"]);
    expect(groupHasActive(system!, "/nope")).toBe(false);
  });
});
