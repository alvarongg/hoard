// Utilidades de bytes de imagen: data: URLs, base64 y nombres de archivo.

/** Límite por defecto del backend (EXTENSION_IMAGE_MAX_MB); el backend es quien decide. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const BASE64_CHUNK = 0x8000;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/avif": "avif",
};

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface DecodedData {
  mime: string;
  bytes: Uint8Array;
}

/** Decodifica una URL `data:image/...` (base64 o percent-encoded). */
export function decodeDataUrl(url: string): DecodedData | null {
  const m = /^data:([^;,]+)((?:;[^;,]+)*),(.*)$/is.exec(url);
  if (!m) return null;
  const mime = (m[1] as string).toLowerCase();
  const payload = m[3] as string;
  try {
    if (/;base64/i.test(m[2] as string)) return { mime, bytes: base64ToBytes(decodeURIComponent(payload)) };
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(payload)) };
  } catch {
    return null;
  }
}

export function extensionForMime(mime: string): string {
  return EXT_BY_MIME[mime.toLowerCase().split(";")[0]?.trim() ?? ""] ?? "img";
}

/** Nombre de archivo razonable a partir de la URL (solo informativo para el backend). */
export function fileNameFor(url: string, mime: string): string {
  const ext = extensionForMime(mime);
  if (url.startsWith("data:") || url.startsWith("blob:")) return `captura.${ext}`;
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    const base = decodeURIComponent(last).replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60);
    return `${base || "imagen"}.${ext}`;
  } catch {
    return `imagen.${ext}`;
  }
}

/** ¿El tipo de contenido es una imagen subible? (rechaza HTML de errores/hotlink). */
export function isImageMime(mime: string | null | undefined): boolean {
  return /^image\/(jpeg|png|webp|gif|bmp)\b/i.test((mime ?? "").trim());
}

const startsWith = (b: Uint8Array, sig: number[], at = 0): boolean => sig.every((v, i) => b[at + i] === v);

/** Tipo real por firma de bytes (para CDNs que responden application/octet-stream). */
export function sniffImageMime(b: Uint8Array): string | null {
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (startsWith(b, [0x42, 0x4d])) return "image/bmp";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}
