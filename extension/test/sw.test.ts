// Service worker con un chrome simulado (no hay navegador real en CI): alarma, ciclo, badge y errores.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeWatch } from "./helpers";

type Listener = (...a: unknown[]) => unknown;

function makeChrome(store: Record<string, unknown>, opts: { alarm?: chrome.alarms.Alarm; granted?: boolean }) {
  const listeners: Record<string, Listener[]> = {};
  const ev = (name: string) => ({ addListener: (f: Listener) => (listeners[name] ??= []).push(f) });
  const alarms = {
    get: vi.fn(async () => opts.alarm),
    create: vi.fn(async () => undefined),
    onAlarm: ev("alarm"),
  };
  const action = { setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined) };
  const chromeMock = {
    runtime: {
      id: "ext",
      getManifest: () => ({ version: "1.0.0" }),
      getPlatformInfo: vi.fn(),
      onMessage: ev("msg"),
      onMessageExternal: ev("ext"),
      onInstalled: ev("installed"),
      onStartup: ev("startup"),
      lastError: undefined,
    },
    storage: {
      local: {
        get: vi.fn(async (k?: string | string[]) => {
          const keys = typeof k === "string" ? [k] : (k ?? Object.keys(store));
          return Object.fromEntries(keys.filter((x) => x in store).map((x) => [x, store[x]]));
        }),
        set: vi.fn(async (o: Record<string, unknown>) => void Object.assign(store, o)),
        remove: vi.fn(async (k: string) => void delete store[k]),
      },
    },
    alarms,
    action,
    contextMenus: { create: vi.fn(), onClicked: ev("menu") },
    permissions: { contains: vi.fn(async () => opts.granted ?? true) },
    scripting: {},
    tabs: { onUpdated: ev("tabUpdated"), onRemoved: ev("tabRemoved") },
  };
  return { chromeMock, listeners, alarms, action };
}

async function boot(opts: { store?: Record<string, unknown>; alarm?: chrome.alarms.Alarm; granted?: boolean; fetchImpl: typeof fetch }) {
  vi.resetModules();
  const store = opts.store ?? { token: "tok", backendUrl: "http://b" };
  const c = makeChrome(store, opts);
  vi.stubGlobal("chrome", c.chromeMock);
  vi.stubGlobal("fetch", opts.fetchImpl);
  await import("@/background/sw");
  const send = (msg: object) =>
    new Promise<unknown>((resolve) => {
      for (const l of c.listeners.msg ?? []) l(msg, { id: "ext" }, resolve);
    });
  return { ...c, store, send };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

beforeEach(() => vi.useRealTimers());
afterEach(() => vi.unstubAllGlobals());

describe("alarma del ciclo", () => {
  it("crea la alarma de 5 min si no existe", async () => {
    const { alarms } = await boot({ fetchImpl: async () => json([]) });
    await vi.waitFor(() => expect(alarms.create).toHaveBeenCalledWith("hoard-pricewatch-cycle", { periodInMinutes: 5, delayInMinutes: 1 }));
  });
  it("recrea una alarma vieja de 15 min (el service worker se despierta con el período nuevo)", async () => {
    const { alarms } = await boot({ alarm: { name: "hoard-pricewatch-cycle", periodInMinutes: 15, scheduledTime: 1 }, fetchImpl: async () => json([]) });
    await vi.waitFor(() => expect(alarms.create).toHaveBeenCalled());
  });
  it("no toca una alarma ya correcta", async () => {
    const { alarms } = await boot({ alarm: { name: "hoard-pricewatch-cycle", periodInMinutes: 5, scheduledTime: 1 }, fetchImpl: async () => json([]) });
    await new Promise((r) => setTimeout(r, 20));
    expect(alarms.create).not.toHaveBeenCalled();
  });
});

describe("diagnóstico y badge", () => {
  it("sin token: no vinculada y badge '!'", async () => {
    const { send, action } = await boot({ store: {}, fetchImpl: async () => json([]) });
    const d = (await send({ type: "diagnose" })) as { linked: boolean };
    expect(d.linked).toBe(false);
    await send({ type: "checkNow" });
    await vi.waitFor(() => expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "!" }));
  });
  it("backend caído / token inválido: el ciclo lo registra en el log con el motivo", async () => {
    const { send, store } = await boot({ fetchImpl: async () => json({ detail: "x" }, 401) });
    const r = (await send({ type: "checkNow" })) as { skipped?: string; error?: string };
    expect(r.skipped).toBe("api_error");
    expect(r.error).toContain("unauthorized");
    expect(JSON.stringify(store.readLog)).toContain("no se pudo leer la lista de watches");
    const d = (await send({ type: "diagnose" })) as { apiError: boolean; apiErrorText: string };
    expect(d.apiError).toBe(true);
    expect(d.apiErrorText).toContain("Token inválido");
  });
  it("sitios sin permiso de host se cuentan y marcan el badge", async () => {
    const watches = [makeWatch("w1", "pricecharting.com"), makeWatch("w2", "pricecharting.com"), makeWatch("w3", "shop.com")];
    const { send, action } = await boot({ granted: false, store: { token: "tok", backendUrl: "http://b", paused: true }, fetchImpl: async () => json(watches) });
    const d = (await send({ type: "diagnose" })) as { missingOrigins: string[]; paused: boolean };
    expect(d.missingOrigins).toEqual(["https://pricecharting.com/*", "https://shop.com/*"]);
    expect(d.paused).toBe(true);
    await send({ type: "checkNow" });
    await vi.waitFor(() => expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: "2" }));
  });
  it("un error de red en un ciclo no traba el siguiente", async () => {
    let calls = 0;
    const { send, store } = await boot({
      fetchImpl: async () => {
        calls++;
        if (calls === 1) throw new Error("boom");
        return json([]);
      },
    });
    const first = (await send({ type: "checkNow" })) as { skipped?: string };
    expect(first.skipped).toBe("api_error"); // fetch falla -> error de red visible
    const second = (await send({ type: "checkNow" })) as { skipped?: string; processed: number };
    expect(second.skipped).toBeUndefined();
    expect((store.lastCycle as { at: string }).at).toBeTruthy();
  });
});

describe("recaptura vía service worker", () => {
  const ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";
  const sendExternal = (listeners: Record<string, ((...a: unknown[]) => unknown)[]>, msg: object, origin: string) =>
    new Promise<unknown>((resolve) => {
      for (const l of listeners.ext ?? []) l(msg, { origin }, resolve);
    });

  it("el mensaje externo 'recapture' respeta el origen y avisa si el watch no es del usuario", async () => {
    const { listeners } = await boot({ fetchImpl: async () => json([]) });
    expect(await sendExternal(listeners, { type: "recapture", watchId: ID }, "https://evil.example")).toMatchObject({ ok: false, error: "forbidden" });
    expect(await sendExternal(listeners, { type: "recapture", watchId: ID }, "http://192.168.0.9:8085")).toMatchObject({ ok: false, error: "not_found" });
    expect(await sendExternal(listeners, { type: "recapture", watchId: "x" }, "http://192.168.0.9:8085")).toMatchObject({ ok: false, error: "bad_request" });
  });

  it("'Elegir …' del popup sobre un watch de PriceCharting explica que no se recaptura por selector", async () => {
    const pc = makeWatch(ID, "pricecharting.com", { selectors: { adapter: "pricecharting" } });
    const { send } = await boot({ fetchImpl: async () => json([pc]) });
    const r = (await send({ type: "beginEditPick", id: ID, field: "price" })) as { ok: boolean; error: string; code: string };
    expect(r.ok).toBe(false);
    expect(r.code).toBe("pricecharting");
    expect(r.error).toContain("PriceCharting");
  });
});
