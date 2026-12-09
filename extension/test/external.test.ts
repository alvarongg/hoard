import { describe, expect, it, vi } from "vitest";
import { handleExternal, type ExternalDeps } from "@/background/external";
import { isAllowedOrigin } from "@/shared/origins";
import { cleanToken, normalizeBackend } from "@/shared/settings";

function deps(origin: string | undefined, token = ""): ExternalDeps & { save: ReturnType<typeof vi.fn> } {
  return {
    version: "0.1.0",
    load: async () => ({ backendUrl: "http://192.168.0.9:8085", token }),
    save: vi.fn(async () => undefined),
    originOf: () => origin,
  };
}
const sender = {} as chrome.runtime.MessageSender;

describe("isAllowedOrigin", () => {
  it("acepta el origen de la app y el de dev; rechaza el resto", () => {
    expect(isAllowedOrigin("http://192.168.0.9:8085")).toBe(true);
    expect(isAllowedOrigin("http://192.168.0.9:8085/")).toBe(true);
    expect(isAllowedOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedOrigin("https://evil.example")).toBe(false);
    expect(isAllowedOrigin(undefined)).toBe(false);
  });
});

describe("handleExternal", () => {
  it("rechaza orígenes no permitidos y no guarda nada", async () => {
    const d = deps("https://evil.example");
    expect(await handleExternal({ type: "link", token: "hoard_x" }, sender, d)).toMatchObject({ ok: false, error: "forbidden" });
    expect(d.save).not.toHaveBeenCalled();
  });

  it("ping informa versión y vinculación", async () => {
    expect(await handleExternal({ type: "ping" }, sender, deps("http://localhost:5173", "hoard_x"))).toEqual({
      ok: true,
      version: "0.1.0",
      linked: true,
      backend: "http://192.168.0.9:8085",
    });
  });

  it("link guarda token y backend normalizado", async () => {
    const d = deps("http://localhost:5173");
    expect(await handleExternal({ type: "link", token: " hoard_abc ", backend: "http://h:1/api/" }, sender, d)).toEqual({ ok: true });
    expect(d.save).toHaveBeenCalledWith({ token: "hoard_abc", backendUrl: "http://h:1" });
  });

  it("valida mensajes mal formados", async () => {
    const d = deps("http://localhost:5173");
    expect(await handleExternal(null, sender, d)).toMatchObject({ error: "bad_request" });
    expect(await handleExternal({ type: "link" }, sender, d)).toMatchObject({ error: "bad_request" });
    expect(await handleExternal({ type: "zzz" }, sender, d)).toMatchObject({ error: "bad_request" });
  });
});

describe("settings helpers", () => {
  it("limpia el token de caracteres no válidos", () => {
    expect(cleanToken(" “hoard_ab-1”\u200b ")).toBe("hoard_ab-1");
  });
  it("normaliza la URL del backend", () => {
    expect(normalizeBackend(" http://a:1/api/ ")).toBe("http://a:1");
  });
});

describe("handleExternal recapture", () => {
  const ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";
  const withRecapture = (origin: string | undefined) => {
    const recapture = vi.fn(async () => ({ ok: true as const, tabId: 3 }));
    return { d: { ...deps(origin), recapture }, recapture };
  };

  it("rechaza orígenes no permitidos sin iniciar nada", async () => {
    const { d, recapture } = withRecapture("https://evil.example");
    expect(await handleExternal({ type: "recapture", watchId: ID }, sender, d)).toMatchObject({ ok: false, error: "forbidden" });
    expect(recapture).not.toHaveBeenCalled();
  });
  it("rechaza sin origen", async () => {
    const { d, recapture } = withRecapture(undefined);
    expect(await handleExternal({ type: "recapture", watchId: ID }, sender, d)).toMatchObject({ ok: false, error: "forbidden" });
    expect(recapture).not.toHaveBeenCalled();
  });
  it("valida watchId, url y campo", async () => {
    const { d, recapture } = withRecapture("http://192.168.0.9:8085");
    for (const bad of [{ watchId: "x" }, { watchId: ID, url: "javascript:1" }, { watchId: ID, field: "zzz" }, {}]) {
      expect(await handleExternal({ type: "recapture", ...bad }, sender, d)).toMatchObject({ ok: false, error: "bad_request" });
    }
    expect(recapture).not.toHaveBeenCalled();
  });
  it("inicia la recaptura con la petición validada", async () => {
    const { d, recapture } = withRecapture("http://localhost:5173");
    expect(await handleExternal({ type: "recapture", watchId: ID, url: "https://a.com/p", field: "stock" }, sender, d)).toEqual({ ok: true });
    expect(recapture).toHaveBeenCalledWith({ watchId: ID, url: "https://a.com/p", field: "stock" });
  });
  it("devuelve el motivo legible si falta el permiso del sitio", async () => {
    const d = { ...deps("http://192.168.0.9:8085"), recapture: vi.fn(async () => ({ ok: false as const, error: "needs_permission" as const, detail: "https://a.com" })) };
    const r = await handleExternal({ type: "recapture", watchId: ID }, sender, d);
    expect(r).toMatchObject({ ok: false, error: "needs_permission" });
    expect((r as { detail: string }).detail).toContain("https://a.com");
  });
});
