// Descarga una imagen desde el navegador del usuario y la sube a HOARD (el backend no
// descarga URLs). Cadena: data: local → fetch del service worker (con cookies y permiso
// del origen) → fetch/canvas dentro de la página (cookies, Referer y blob: de la página).
import { base64ToBytes, decodeDataUrl, fileNameFor, isImageMime, MAX_IMAGE_BYTES, sniffImageMime } from "@/shared/imageBytes";
import type { ApiResult, ImageMeta } from "@/types";
import type { HoardClient } from "./client";

export type PageFetchResult = { ok: true; mime: string; base64: string } | { ok: false; error: string };

export interface CaptureDeps {
  fetchFn: typeof fetch;
  fetchInPage: (tabId: number, url: string) => Promise<PageFetchResult>;
  client: Pick<HoardClient, "uploadImage">;
}

export interface CaptureRequest {
  itemId: string;
  url: string;
  pageUrl: string;
  tabId: number | null;
}

export type CaptureOutcome =
  | { ok: true; via: "data" | "background" | "page"; bytes: number }
  | { ok: false; kind: "duplicate" | "too_large" | "not_image" | "fetch_failed" | "api"; error: string };

type Fetched = { ok: true; blob: Blob; via: "data" | "background" | "page" } | { ok: false; kind: "too_large" | "not_image" | "fetch_failed"; error: string };

const fail = (kind: "too_large" | "not_image" | "fetch_failed", error: string): Fetched => ({ ok: false, kind, error });

function fromBytes(bytes: Uint8Array, mime: string | null, via: "data" | "background" | "page"): Fetched {
  if (bytes.length > MAX_IMAGE_BYTES) return fail("too_large", "La imagen supera el límite de tamaño.");
  const real = sniffImageMime(bytes) ?? (isImageMime(mime) ? (mime as string) : null);
  if (!real) return fail("not_image", "La URL no devolvió una imagen (puede ser una protección anti-hotlink).");
  return { ok: true, blob: new Blob([bytes as BlobPart], { type: real }), via };
}

async function viaBackground(url: string, fetchFn: typeof fetch): Promise<Fetched> {
  let resp: Response;
  try {
    resp = await fetchFn(url, { credentials: "include" });
  } catch (e) {
    return fail("fetch_failed", `No se pudo descargar: ${String(e).slice(0, 120)}`);
  }
  if (!resp.ok) return fail("fetch_failed", `El sitio respondió ${resp.status}.`);
  const declared = Number(resp.headers.get("content-length") ?? 0);
  if (declared > MAX_IMAGE_BYTES) return fail("too_large", "La imagen supera el límite de tamaño.");
  const bytes = new Uint8Array(await resp.arrayBuffer());
  return fromBytes(bytes, resp.headers.get("content-type"), "background");
}

async function viaPage(url: string, tabId: number | null, deps: CaptureDeps): Promise<Fetched> {
  if (tabId === null) return fail("fetch_failed", "No hay pestaña desde la que descargar.");
  const r = await deps.fetchInPage(tabId, url).catch((e: unknown) => ({ ok: false as const, error: String(e) }));
  if (!r.ok) return fail("fetch_failed", r.error);
  return fromBytes(base64ToBytes(r.base64), r.mime, "page");
}

export async function fetchImage(url: string, tabId: number | null, deps: CaptureDeps): Promise<Fetched> {
  if (url.startsWith("data:")) {
    const d = decodeDataUrl(url);
    return d ? fromBytes(d.bytes, d.mime, "data") : fail("not_image", "Imagen data: inválida.");
  }
  if (!url.startsWith("blob:")) {
    const first = await viaBackground(url, deps.fetchFn);
    if (first.ok || first.kind === "too_large") return first;
  }
  return viaPage(url, tabId, deps);
}

function describeUpload(r: Extract<ApiResult<unknown>, { ok: false }>): CaptureOutcome {
  if (r.status === 409) return { ok: false, kind: "duplicate", error: "Esa imagen ya estaba en el catálogo del ítem." };
  const detail = r.detail ? `: ${r.detail.slice(0, 160)}` : "";
  return { ok: false, kind: "api", error: `El backend la rechazó (${r.status ?? r.error})${detail}` };
}

export async function captureAndUpload(deps: CaptureDeps, req: CaptureRequest): Promise<CaptureOutcome> {
  const got = await fetchImage(req.url, req.tabId, deps);
  if (!got.ok) return got;
  const meta: ImageMeta = { originUrl: req.url.startsWith("http") ? req.url : "", pageUrl: req.pageUrl };
  const up = await deps.client.uploadImage(req.itemId, got.blob, fileNameFor(req.url, got.blob.type), meta);
  return up.ok ? { ok: true, via: got.via, bytes: got.blob.size } : describeUpload(up);
}
