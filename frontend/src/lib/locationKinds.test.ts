import { describe, expect, it } from "vitest";
import { locationKindLabel, normalizeLocationKind, resolveLocationKind } from "./locationKinds";

describe("locationKinds", () => {
  it("maps legacy translated texts to stable keys", () => {
    expect(resolveLocationKind("habitación")).toBe("room");
    expect(resolveLocationKind("Schublade")).toBe("drawer");
    expect(resolveLocationKind("room")).toBe("room");
  });

  it("keeps custom text and handles empty values", () => {
    expect(resolveLocationKind("bodega")).toBeNull();
    expect(normalizeLocationKind("bodega")).toBe("bodega");
    expect(normalizeLocationKind(null)).toBe("");
  });

  it("labels keys through i18n and custom text as is", () => {
    const t = ((k: string) => `T:${k}`) as never;
    expect(locationKindLabel(t, "habitación")).toBe("T:locations.kinds.room");
    expect(locationKindLabel(t, "bodega")).toBe("bodega");
  });
});
