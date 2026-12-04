// Captura en el service worker: inyección del panel, menú contextual y enrutado de mensajes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCapture, IMAGE_ORIGINS, MENU_ID, MENU_TITLE } from "@/background/capture";
import type { CaptureClient } from "@/background/capture";

type Listener = (...a: unknown[]) => unknown;

function setup(opts: { tabUrl?: string; granted?: boolean; pageResult?: unknown } = {}) {
  const listeners: Record<string, Listener[]> = {};
  const ev = (n: string) => ({ addListener: (f: Listener) => (listeners[n] ??= []).push(f) });
  const chromeMock = {
    runtime: { onInstalled: ev("installed"), lastError: undefined },
    contextMenus: { create: vi.fn(), onClicked: ev("menu") },
    tabs: {
      get: vi.fn(async () => ({ url: opts.tabUrl ?? "https://shop.example/p" })),
      sendMessage: vi.fn(async () => opts.pageResult ?? { ok: true }),
    },
    scripting: { executeScript: vi.fn(async () => []) },
    permissions: { contains: vi.fn(async () => opts.granted ?? true) },
  };
  vi.stubGlobal("chrome", chromeMock);
  const client = {
    uploadImage: vi.fn(async () => ({ ok: true as const, data: {} })),
    imageTargets: vi.fn(async () => ({ ok: true as const, data: [{ id: "w", title: "T", pending_images: 0 }] })),
    imageCollections: vi.fn(async () => ({ ok: true as const, data: [] })),
  };
  const fetchFn = vi.fn(async () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0]), { headers: { "content-type": "image/png" } }));
  const deps: CaptureClient = { fetchFn: fetchFn as unknown as typeof fetch, fetchInPage: async () => ({ ok: false, error: "x" }), client };
  const cap = createCapture(deps);
  return { cap, chromeMock, client, listeners, fetchFn };
}

afterEach(() => vi.unstubAllGlobals());

describe("createCapture", () => {
  it("begin inyecta content.js y manda startCapture con el estado del permiso", async () => {
    const { cap, chromeMock } = setup({ granted: false });
    expect(await cap.begin(5, ["https://cdn/x.jpg"])).toEqual({ ok: true });
    expect(chromeMock.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 5 }, files: ["content.js"] });
    expect(chromeMock.tabs.sendMessage).toHaveBeenCalledWith(5, { type: "startCapture", preselect: ["https://cdn/x.jpg"], hasPermission: false });
    expect(chromeMock.permissions.contains).toHaveBeenCalledWith({ origins: IMAGE_ORIGINS });
  });
  it("begin rechaza páginas que no son http(s)", async () => {
    const { cap, chromeMock } = setup({ tabUrl: "chrome://extensions" });
    const r = await cap.begin(5);
    expect(r.ok).toBe(false);
    expect(chromeMock.scripting.executeScript).not.toHaveBeenCalled();
  });
  it("begin informa si no se puede inyectar", async () => {
    const { cap, chromeMock } = setup();
    chromeMock.scripting.executeScript.mockRejectedValueOnce(new Error("Cannot access"));
    const r = await cap.begin(5);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("Cannot access");
  });
  it("registra el menú contextual para imágenes y lo dispara con srcUrl", async () => {
    const { cap, chromeMock, listeners } = setup();
    cap.registerMenu();
    listeners.installed![0]!();
    expect(chromeMock.contextMenus.create).toHaveBeenCalledWith({ id: MENU_ID, title: MENU_TITLE, contexts: ["image"] }, expect.any(Function));
    listeners.menu![0]!({ menuItemId: MENU_ID, srcUrl: "https://cdn/img.jpg" }, { id: 9 });
    await vi.waitFor(() => expect(chromeMock.tabs.sendMessage).toHaveBeenCalledWith(9, expect.objectContaining({ preselect: ["https://cdn/img.jpg"] })));
  });
  it("ignora clics de otros menús", async () => {
    const { cap, chromeMock, listeners } = setup();
    cap.registerMenu();
    listeners.menu![0]!({ menuItemId: "otro", srcUrl: "x" }, { id: 9 });
    await Promise.resolve();
    expect(chromeMock.tabs.sendMessage).not.toHaveBeenCalled();
  });
  it("handle enruta imageTargets/imageCollections y devuelve null para otros mensajes", async () => {
    const { cap, client } = setup();
    expect(await cap.handle({ type: "imageTargets", q: "z", collectionId: "c" } as never, 1)).toMatchObject({ ok: true });
    expect(client.imageTargets).toHaveBeenCalledWith("z", "c");
    await cap.handle({ type: "imageCollections" }, 1);
    expect(client.imageCollections).toHaveBeenCalled();
    expect(cap.handle({ type: "wishlist" }, 1)).toBeNull();
  });
  it("uploadImage descarga y sube usando la pestaña del remitente", async () => {
    const { cap, client, fetchFn } = setup();
    const r = await cap.handle({ type: "uploadImage", itemId: "w", url: "https://cdn/i.png", pageUrl: "https://p/" } as never, 4);
    expect(r).toMatchObject({ ok: true, via: "background" });
    expect(fetchFn).toHaveBeenCalled();
    expect(client.uploadImage).toHaveBeenCalledOnce();
  });
  it("uploadImage con blob: pide la lectura a la página de la pestaña", async () => {
    const { cap, chromeMock } = setup({ pageResult: { ok: true, mime: "image/png", base64: "iVBORw0K" } });
    const r = await cap.handle({ type: "uploadImage", itemId: "w", url: "blob:https://p/x", pageUrl: "https://p/" } as never, 4);
    expect(r).toMatchObject({ ok: true, via: "page" });
    expect(chromeMock.tabs.sendMessage).toHaveBeenCalledWith(4, { type: "fetchInPage", url: "blob:https://p/x" });
  });
});
