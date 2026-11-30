import { describe, it, expect } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { applyOptimisticUpdate } from "./optimistic";

function client() {
  const qc = new QueryClient();
  qc.setQueryData(["collections"], [
    { id: "1", name: "A" },
    { id: "2", name: "B" },
  ]);
  qc.setQueryData(["collections", "1"], { id: "1", name: "A" });
  qc.setQueryData(["suppliers"], [{ id: "9", name: "S" }]);
  return qc;
}

describe("applyOptimisticUpdate", () => {
  it("appends a row on POST to the matching list only", () => {
    const qc = client();
    applyOptimisticUpdate(qc, { entityType: "collections", entityId: null, method: "POST", body: { name: "C" } });
    const rows = qc.getQueryData<{ id: string; name: string }[]>(["collections"]);
    expect(rows).toHaveLength(3);
    expect(rows?.[2]?.name).toBe("C");
    expect(rows?.[2]?.id).toMatch(/^offline-/);
    expect(qc.getQueryData<unknown[]>(["suppliers"])).toHaveLength(1);
  });

  it("patches list and detail on PUT", () => {
    const qc = client();
    applyOptimisticUpdate(qc, { entityType: "collections", entityId: "1", method: "PUT", body: { name: "A2" } });
    expect(qc.getQueryData<{ name: string }[]>(["collections"])?.[0]?.name).toBe("A2");
    expect(qc.getQueryData<{ name: string }>(["collections", "1"])?.name).toBe("A2");
  });

  it("removes the row on DELETE", () => {
    const qc = client();
    applyOptimisticUpdate(qc, { entityType: "collections", entityId: "2", method: "DELETE", body: null });
    expect(qc.getQueryData<unknown[]>(["collections"])).toHaveLength(1);
  });
});

describe("findUpdatedAt", () => {
  it("reads updatedAt of a cached list row or detail", async () => {
    const { findUpdatedAt } = await import("./optimistic");
    const qc = new QueryClient();
    qc.setQueryData(["collections"], [{ id: "1", updatedAt: "2026-01-01T00:00:00" }]);
    qc.setQueryData(["collections", "2"], { id: "2", updatedAt: "2026-02-02T00:00:00" });
    expect(findUpdatedAt(qc, "collections", "1")).toBe("2026-01-01T00:00:00");
    expect(findUpdatedAt(qc, "collections", "2")).toBe("2026-02-02T00:00:00");
    expect(findUpdatedAt(qc, "collections", "9")).toBeNull();
    expect(findUpdatedAt(qc, "suppliers", "1")).toBeNull();
  });
});
