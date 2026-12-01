// Cadena de descarga y subida: data: → fetch del SW → fetch/canvas de la página.
import { describe, expect, it, vi } from "vitest";
import { captureAndUpload, type CaptureDeps, type PageFetchResult } from "@/background/imageUpload";
import { bytesToBase64 } from "@/shared/imageBytes";
import type { ApiResult } from "@/types";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const REQ = { itemId: "w1", url: "https://cdn.example/a/pic.png", pageUrl: "https://shop.example/p", tabId: 7 };

function deps(over: { fetchFn?: typeof fetch; page?: PageFetchResult; up?: ApiResult<unknown> } = {}) {
  const uploadImage = vi.fn(async () => over.up ?? ({ ok: true, data: {} } as ApiResult<unknown>));
  const fetchInPage = vi.fn(async () => over.page ?? ({ ok: false, error: "sin página" } as PageFetchResult));
  const fetchFn = over.fetchFn ?? (vi.fn(async () => new Response(PNG, { headers: { "content-type": "image/png" } })) as unknown as typeof fetch);
  const d: CaptureDeps = { fetchFn, fetchInPage, client: { uploadImage } };
  return { d, uploadImage, fetchInPage, fetchFn };
}

describe("captureAndUpload", () => {
  it("descarga con el service worker y sube con la URL de origen", async () => {
    const { d, uploadImage, fetchFn } = deps();
    const r = await captureAndUpload(d, REQ);
    expect(r).toMatchObject({ ok: true, via: "background" });
    expect(fetchFn).toHaveBeenCalledWith(REQ.url, { credentials: "include" });
    const call = (uploadImage.mock.calls as unknown as [string, Blob, string, { originUrl: string; pageUrl: string }][])[0]!;
    expect(call[0]).toBe("w1");
    expect(call[1].type).toBe("image/png");
    expect(call[2]).toBe("pic.png");
    expect(call[3]).toEqual({ originUrl: REQ.url, pageUrl: REQ.pageUrl });
  });
  it("data: se decodifica localmente sin red", async () => {
    const { d, fetchFn, uploadImage } = deps();
    const r = await captureAndUpload(d, { ...REQ, url: `data:image/png;base64,${bytesToBase64(PNG)}` });
    expect(r).toMatchObject({ ok: true, via: "data" });
    expect(fetchFn).not.toHaveBeenCalled();
    expect((uploadImage.mock.calls as unknown as [string, Blob, string, { originUrl: string }][])[0]![3].originUrl).toBe("");
  });
  it("blob: va siempre por la página", async () => {
    const { d, fetchFn, fetchInPage } = deps({ page: { ok: true, mime: "image/png", base64: bytesToBase64(PNG) } });
    const r = await captureAndUpload(d, { ...REQ, url: "blob:https://shop.example/abc" });
    expect(r).toMatchObject({ ok: true, via: "page" });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(fetchInPage).toHaveBeenCalledWith(7, "blob:https://shop.example/abc");
  });
  it("si el service worker falla (CORS), reintenta desde la página", async () => {
    const fetchFn = vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    const { d, fetchInPage } = deps({ fetchFn, page: { ok: true, mime: "", base64: bytesToBase64(PNG) } });
    expect(await captureAndUpload(d, REQ)).toMatchObject({ ok: true, via: "page" });
    expect(fetchInPage).toHaveBeenCalledOnce();
  });
  it("rechaza respuestas HTML (anti-hotlink) aunque el status sea 200", async () => {
    const fetchFn = vi.fn(async () => new Response("<html>no</html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    const { d, uploadImage } = deps({ fetchFn });
    const r = await captureAndUpload(d, REQ);
    expect(r).toMatchObject({ ok: false, kind: "fetch_failed" });
    expect(uploadImage).not.toHaveBeenCalled();
  });
  it("acepta application/octet-stream si los bytes son una imagen", async () => {
    const fetchFn = vi.fn(async () => new Response(PNG, { headers: { "content-type": "application/octet-stream" } })) as unknown as typeof fetch;
    expect(await captureAndUpload(deps({ fetchFn }).d, REQ)).toMatchObject({ ok: true, via: "background" });
  });
  it("corta por tamaño sin intentar otras vías", async () => {
    const fetchFn = vi.fn(async () => new Response(PNG, { headers: { "content-type": "image/png", "content-length": String(40 * 1024 * 1024) } })) as unknown as typeof fetch;
    const { d, fetchInPage } = deps({ fetchFn });
    expect(await captureAndUpload(d, REQ)).toMatchObject({ ok: false, kind: "too_large" });
    expect(fetchInPage).not.toHaveBeenCalled();
  });
  it("sin pestaña ni red devuelve un error claro", async () => {
    const fetchFn = vi.fn(async () => new Response("", { status: 403 })) as unknown as typeof fetch;
    const r = await captureAndUpload(deps({ fetchFn }).d, { ...REQ, tabId: null });
    expect(r).toMatchObject({ ok: false, kind: "fetch_failed" });
  });
  it("409 del backend se informa como repetida", async () => {
    const { d } = deps({ up: { ok: false, error: "server", status: 409, detail: "dup" } });
    expect(await captureAndUpload(d, REQ)).toMatchObject({ ok: false, kind: "duplicate" });
  });
  it("422 del backend se informa con el motivo", async () => {
    const { d } = deps({ up: { ok: false, error: "validation", status: 422, detail: "Image is too small" } });
    const r = await captureAndUpload(d, REQ);
    expect(r).toMatchObject({ ok: false, kind: "api" });
    expect(r.ok ? "" : r.error).toContain("too small");
  });
});
