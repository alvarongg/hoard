import { describe, expect, it } from "vitest";
import { computeBadge, describeWatch, nextCheckMs } from "@/shared/watchStatus";
import { makeWatch } from "./helpers";

const NOW = Date.parse("2026-12-01T12:00:00");

describe("describeWatch", () => {
  it("watch recién creado sin lecturas: pendiente", () => {
    const v = describeWatch(makeWatch("a"), NOW, true);
    expect(v.state).toBe("pending");
    expect(v.lastText).toBe("Todavía no se escaneó");
    expect(v.nextText).toContain("próximo ciclo");
  });
  it("sin permiso de host: lo dice con el dominio", () => {
    const v = describeWatch(makeWatch("a", "pricecharting.com"), NOW, false);
    expect(v.state).toBe("no_permission");
    expect(v.reason).toContain("pricecharting.com");
  });
  it("error muestra el motivo y reintenta a los 30 min", () => {
    const w = makeWatch("a", "a.com", { last_checked_at: new Date(NOW - 10 * 60_000).toISOString(), last_status: "error", last_error: "selector de precio no encontrado", due: false });
    const v = describeWatch(w, NOW, true);
    expect(v.state).toBe("error");
    expect(v.reason).toBe("selector de precio no encontrado");
    expect(nextCheckMs(w)).toBe(NOW + 20 * 60_000);
  });
  it("ok con próximo escaneo según el intervalo", () => {
    const w = makeWatch("a", "a.com", { last_checked_at: new Date(NOW - 60_000).toISOString(), last_status: "ok", due: false });
    expect(describeWatch(w, NOW, true).state).toBe("ok");
    expect(nextCheckMs(w)).toBe(NOW - 60_000 + 360 * 60_000);
  });
  it("pausado no tiene próximo", () => {
    const w = makeWatch("a", "a.com", { enabled: false });
    expect(describeWatch(w, NOW, true).state).toBe("paused");
    expect(nextCheckMs(w)).toBeNull();
  });
});

describe("computeBadge", () => {
  const ok = { linked: true, pendingAlta: false, missingPermissions: 0, errors: 0, apiError: false };
  it("prioriza sin vincular/API caída, luego permisos, errores y alta pendiente", () => {
    expect(computeBadge({ ...ok, linked: false }).text).toBe("!");
    expect(computeBadge({ ...ok, apiError: true }).text).toBe("!");
    expect(computeBadge({ ...ok, missingPermissions: 2, errors: 1, pendingAlta: true }).text).toBe("2");
    expect(computeBadge({ ...ok, errors: 3, pendingAlta: true }).text).toBe("3");
    expect(computeBadge({ ...ok, pendingAlta: true }).text).toBe("1");
    expect(computeBadge(ok).text).toBe("");
  });
});
