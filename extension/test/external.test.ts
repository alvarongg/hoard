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
