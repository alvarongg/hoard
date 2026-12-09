import { describe, expect, it } from "vitest";
import { normalizeRouteKey } from "./routeKey";

describe("normalizeRouteKey", () => {
  it("collapses tab and selection sub-paths into their page", () => {
    expect(normalizeRouteKey("/settings/account")).toBe("/settings");
    expect(normalizeRouteKey("/locations/abc")).toBe("/locations");
    expect(normalizeRouteKey("/audits/42")).toBe("/audits");
  });
  it("keeps distinct pages distinct", () => {
    expect(normalizeRouteKey("/settings/backups")).toBe("/settings/backups");
    expect(normalizeRouteKey("/collections/1/gaps")).toBe(
      "/collections/1/gaps",
    );
    expect(normalizeRouteKey("/")).toBe("/");
  });
});
