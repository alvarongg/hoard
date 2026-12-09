import { describe, expect, it, vi } from "vitest";
import { createRecapture, type RecaptureDeps, type RecaptureSession } from "@/background/recapture";
import { makeWatch } from "./helpers";
import type { Watch } from "@/types";

const ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";
const URL_ = "https://shop.example/productos/x/";

function setup(over: Partial<RecaptureDeps> = {}, watch: Partial<Watch> = {}) {
  let session: RecaptureSession | null = null;
  const w = makeWatch(ID, "shop.example", { url: URL_ + "?entry_path=category", ...watch });
  const deps: RecaptureDeps = {
    listWatches: vi.fn(async () => ({ ok: true as const, data: [w] })),
    savePatch: vi.fn(async () => ({ ok: true })),
    testWatch: vi.fn(async () => ({ ok: true, nameText: "", priceText: "$ 1", stockText: "", structuredPrice: "" })),
    recheck: vi.fn(),
    preview: vi.fn(async () => ({ ok: false as const, error: "network" as const })),
    getSession: vi.fn(async () => session),
    setSession: vi.fn(async (s) => void (session = s)),
    findTab: vi.fn(async () => null),
    openTab: vi.fn(async () => 7),
    focusTab: vi.fn(async () => undefined),
    waitComplete: vi.fn(async () => undefined),
    hasPermission: vi.fn(async () => true),
    inject: vi.fn(async () => undefined),
    send: vi.fn(async () => undefined),
    ...over,
  };
  return { deps, rec: createRecapture(deps), session: () => session, watch: w };
}

describe("recapture.begin", () => {
  it("abre la URL guardada sin tracking, inyecta el panel y manda el estado del watch", async () => {
    const { deps, rec, session } = setup();
    const r = await rec.begin({ watchId: ID, field: "price" });
    expect(r).toEqual({ ok: true, tabId: 7 });
    expect(deps.openTab).toHaveBeenCalledWith(URL_);
    expect(deps.inject).toHaveBeenCalledWith(7);
    const msg = (deps.send as ReturnType<typeof vi.fn>).mock.calls[0][1] as { type: string; init: { watchId: string; field: string; fields: string[]; savedUrl: string } };
    expect(msg.type).toBe("startRecapture");
    expect(msg.init).toMatchObject({ watchId: ID, field: "price", fields: ["name", "price", "stock"], savedUrl: URL_ + "?entry_path=category" });
    expect(session()).toMatchObject({ watchId: ID, tabId: 7 });
  });
  it("enfoca la pestaña ya abierta en esa URL en lugar de abrir otra", async () => {
    const { deps, rec } = setup({ findTab: vi.fn(async () => 3) });
    await rec.begin({ watchId: ID });
    expect(deps.openTab).not.toHaveBeenCalled();
    expect(deps.focusTab).toHaveBeenCalledWith(3);
  });
  it("usa la URL editada y conserva los parámetros de variante pero quita tracking", async () => {
    const { deps, rec } = setup();
    await rec.begin({ watchId: ID, url: "https://shop.example/p?color=rojo&utm_source=x&fbclid=1" });
    expect(deps.openTab).toHaveBeenCalledWith("https://shop.example/p?color=rojo");
  });
  it("PriceCharting no se recaptura por selector", async () => {
    const { rec, deps } = setup({}, { selectors: { adapter: "pricecharting" } });
    expect(await rec.begin({ watchId: ID })).toEqual({ ok: false, error: "pricecharting" });
    expect(deps.openTab).not.toHaveBeenCalled();
  });
  it("watch ajeno o inexistente => not_found; sin vincular => no_link", async () => {
    const { rec } = setup();
    expect(await rec.begin({ watchId: "11111111-1111-1111-1111-111111111111" })).toEqual({ ok: false, error: "not_found" });
    const unlinked = setup({ listWatches: vi.fn(async () => ({ ok: false as const, error: "no_token" as const })) });
    expect(await unlinked.rec.begin({ watchId: ID })).toEqual({ ok: false, error: "no_link" });
  });
  it("sin permiso del sitio deja la sesión pendiente y no inyecta", async () => {
    const { deps, rec, session } = setup({ hasPermission: vi.fn(async () => false) });
    const r = await rec.begin({ watchId: ID });
    expect(r).toEqual({ ok: false, error: "needs_permission", detail: "https://shop.example" });
    expect(deps.inject).not.toHaveBeenCalled();
    expect(session()?.pendingPermission).toBe(true);
    expect(await rec.pending()).toMatchObject({ watchId: ID, origin: "https://shop.example" });
  });
  it("resume tras conceder el permiso inyecta y limpia el pendiente", async () => {
    let granted = false;
    const { deps, rec, session } = setup({ hasPermission: vi.fn(async () => granted) });
    await rec.begin({ watchId: ID });
    granted = true;
    expect(await rec.resume()).toEqual({ ok: true, tabId: 7 });
    expect(deps.inject).toHaveBeenCalledTimes(1);
    expect(session()?.pendingPermission).toBeUndefined();
  });
  it("una pestaña no inyectable (chrome://, Web Store) da un error claro", async () => {
    const { rec } = setup({ inject: vi.fn(async () => { throw new Error("Cannot access a chrome:// URL"); }) });
    const r = await rec.begin({ watchId: ID });
    expect(r).toMatchObject({ ok: false, error: "cannot_inject" });
    expect((r as { detail: string }).detail).toContain("chrome://");
  });
});

describe("recapture.save", () => {
  const sel = { css: "#s", xpath: "", sample: "1", attr: null as null };
  it("guarda el parche, relee y devuelve el resultado real", async () => {
    const { deps, rec } = setup();
    const r = await rec.save({ watchId: ID, drafts: { stock: sel }, currency: "", numberFormat: "auto", stockRegex: "" });
    expect(r.ok).toBe(true);
    expect(deps.savePatch).toHaveBeenCalledWith(ID, expect.objectContaining({ selectors: expect.objectContaining({ stock: sel }) }));
    expect(deps.recheck).toHaveBeenCalledWith(ID);
    expect(r.test).toMatchObject({ priceText: "$ 1" });
  });
  it("sin cambios no llama al backend", async () => {
    const { deps, rec } = setup();
    expect(await rec.save({ watchId: ID, drafts: {}, currency: "", numberFormat: "auto", stockRegex: "" })).toEqual({ ok: true, nothing: true });
    expect(deps.savePatch).not.toHaveBeenCalled();
  });
  it("propaga el error del backend y no relee", async () => {
    const { deps, rec } = setup({ savePatch: vi.fn(async () => ({ ok: false, error: "boom" })) });
    const r = await rec.save({ watchId: ID, drafts: { stock: sel }, currency: "", numberFormat: "auto", stockRegex: "" });
    expect(r).toEqual({ ok: false, error: "boom" });
    expect(deps.testWatch).not.toHaveBeenCalled();
  });
});

describe("recapture: navegación de la pestaña", () => {
  it("reinyecta el panel cuando la pestaña recarga y lo cierra cuando se cierra", async () => {
    const { deps, rec, session } = setup();
    await rec.begin({ watchId: ID });
    (deps.inject as ReturnType<typeof vi.fn>).mockClear();
    await rec.onTabComplete(99);
    expect(deps.inject).not.toHaveBeenCalled();
    await rec.onTabComplete(7);
    expect(deps.inject).toHaveBeenCalledWith(7);
    await rec.onTabRemoved(7);
    expect(session()).toBeNull();
  });
});
