import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dismissAutoAssigned,
  getAutoAssignSnapshot,
  notifyAutoAssigned,
  subscribeAutoAssign,
} from "./autoAssignNotice";

const entry = {
  collectionId: "c1",
  collectionName: "Zelda",
  catalogIds: ["k1"],
  subCategoryIds: [],
  catalogs: [{ id: "k1", name: "Nintendo 64" }],
  subCategories: [],
};

describe("autoAssignNotice", () => {
  afterEach(() => dismissAutoAssigned());

  it("stores the entries reported by a response and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAutoAssign(listener);
    notifyAutoAssigned({ id: "x", autoAssigned: [entry] });
    expect(getAutoAssignSnapshot()).toEqual([entry]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("ignores responses without or with empty autoAssigned", () => {
    notifyAutoAssigned({ autoAssigned: [] });
    notifyAutoAssigned({ other: 1 });
    notifyAutoAssigned([entry]);
    notifyAutoAssigned(null);
    expect(getAutoAssignSnapshot()).toEqual([]);
  });

  it("dismiss clears the notice", () => {
    notifyAutoAssigned({ autoAssigned: [entry] });
    dismissAutoAssigned();
    expect(getAutoAssignSnapshot()).toEqual([]);
  });
});
