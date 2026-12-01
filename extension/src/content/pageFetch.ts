// Descarga dentro de la página: usa las cookies/Referer/blob: de la propia web.
// 1) fetch con credenciales; 2) si CORS lo impide, dibuja el <img> ya cargado en un canvas.
import { bytesToBase64, MAX_IMAGE_BYTES } from "@/shared/imageBytes";
import type { PageFetchResult } from "@/background/imageUpload";

async function viaFetch(url: string): Promise<PageFetchResult | null> {
  try {
    const resp = await fetch(url, { credentials: "include" });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (blob.size > MAX_IMAGE_BYTES) return { ok: false, error: "La imagen supera el límite de tamaño." };
    return { ok: true, mime: blob.type, base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
  } catch {
    return null;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function viaCanvas(url: string, doc: Document): Promise<PageFetchResult | null> {
  const img = [...doc.images].find((i) => i.currentSrc === url || i.src === url);
  if (!img || !img.complete || !img.naturalWidth) return null;
  try {
    const canvas = doc.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d")?.drawImage(img, 0, 0);
    let blob = await toBlob(canvas, "image/png");
    if (blob && blob.size > MAX_IMAGE_BYTES) blob = await toBlob(canvas, "image/jpeg", 0.92);
    if (!blob) return null;
    return { ok: true, mime: blob.type, base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
  } catch {
    return null; // canvas "tainted": la imagen no permite lectura cross-origin
  }
}

export async function fetchInPage(url: string, doc: Document = document): Promise<PageFetchResult> {
  const viaNet = await viaFetch(url);
  if (viaNet) return viaNet;
  const viaDraw = await viaCanvas(url, doc);
  return viaDraw ?? { ok: false, error: "La web no permite leer esta imagen (CORS). Concedé el permiso de sitios en el popup." };
}
