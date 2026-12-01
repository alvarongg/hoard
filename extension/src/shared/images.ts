// Detección de imágenes de una página: <img>/srcset/lazy-load, background-image,
// og:image, JSON-LD y enlaces directos a imagen. Funciones puras sobre un Document.

export type ImageKind = "img" | "link" | "background" | "meta" | "jsonld";

export interface ImageCandidate {
  /** URL absoluta (http, https, data: o blob:), sin fragmento. */
  url: string;
  /** Dimensiones conocidas (0 si no se saben todavía). */
  width: number;
  height: number;
  kind: ImageKind;
  alt: string;
  /** Elemento de la página que la muestra (para marcarlo y elegirlo con un clic). */
  el?: Element;
}

export const MIN_SIDE_PX = 64;
export const MAX_CANDIDATES = 200;
const BACKGROUND_SCAN_LIMIT = 4000;
const LAZY_ATTRS = ["data-src", "data-lazy-src", "data-original", "data-lazy", "data-zoom-image", "data-large-image"];
const LAZY_SRCSET_ATTRS = ["data-srcset", "data-lazy-srcset"];
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)(\?|#|$)/i;
const KIND_RANK: Record<ImageKind, number> = { link: 5, jsonld: 4, meta: 3, img: 2, background: 1 };
const X_DESCRIPTOR_SCALE = 1000;

export interface SrcsetEntry {
  url: string;
  /** Ancho en px, o `x * 1000` para descriptores de densidad (solo para comparar). */
  score: number;
}

/** Parsea un `srcset` (tolera URLs data: con comas y entradas sin descriptor). */
export function parseSrcset(srcset: string): SrcsetEntry[] {
  const out: SrcsetEntry[] = [];
  let i = 0;
  const n = srcset.length;
  while (i < n) {
    while (i < n && /[\s,]/.test(srcset[i] as string)) i++;
    let j = i;
    while (j < n && !/\s/.test(srcset[j] as string)) j++;
    let url = srcset.slice(i, j);
    i = j;
    let descriptor = "";
    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
    } else {
      const comma = srcset.indexOf(",", i);
      const end = comma === -1 ? n : comma;
      descriptor = srcset.slice(i, end).trim();
      i = end + 1;
    }
    if (!url) continue;
    const m = /^(\d+(?:\.\d+)?)([wx])$/.exec(descriptor);
    const score = m ? Number(m[1]) * (m[2] === "x" ? X_DESCRIPTOR_SCALE : 1) : X_DESCRIPTOR_SCALE;
    out.push({ url, score });
  }
  return out;
}

/** Entrada de mayor resolución de un srcset, ya resuelta contra `base`. */
export function bestFromSrcset(srcset: string | null | undefined, base: string): SrcsetEntry | null {
  if (!srcset) return null;
  let best: SrcsetEntry | null = null;
  for (const e of parseSrcset(srcset)) {
    const url = resolveImageUrl(e.url, base);
    if (url && (!best || e.score > best.score)) best = { url, score: e.score };
  }
  return best;
}

/** Normaliza una URL de imagen; null si no es descargable (vacía, javascript:, svg...). */
export function resolveImageUrl(raw: string | null | undefined, base: string): string | null {
  const value = (raw ?? "").trim();
  if (!value || value.startsWith("#")) return null;
  if (/^data:/i.test(value)) return /^data:image\/(?!svg)/i.test(value) ? value : null;
  try {
    const u = new URL(value, base);
    if (!/^(https?|blob):$/.test(u.protocol)) return null;
    if (/\.svg($|\?)/i.test(u.pathname + u.search)) return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function backgroundUrls(css: string): string[] {
  const urls: string[] = [];
  for (const m of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi)) {
    const v = m[1] ?? m[2] ?? m[3];
    if (v) urls.push(v);
  }
  return urls;
}

function jsonLdImages(node: unknown, out: string[], depth = 0): void {
  if (depth > 6 || node === null || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => jsonLdImages(n, out, depth + 1));
  const rec = node as Record<string, unknown>;
  for (const [key, value] of Object.entries(rec)) {
    if (key === "image" || key === "images") collectImageValue(value, out);
    else jsonLdImages(value, out, depth + 1);
  }
}

function collectImageValue(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectImageValue(v, out));
  else if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    collectImageValue(rec.url ?? rec.contentUrl, out);
  }
}

function dimension(el: Element, name: "naturalWidth" | "naturalHeight", attr: string): number {
  const natural = (el as HTMLImageElement)[name];
  if (typeof natural === "number" && natural > 0) return natural;
  const declared = Number.parseInt(el.getAttribute(attr) ?? "", 10);
  return Number.isFinite(declared) ? declared : 0;
}

function pictureSources(img: Element): string[] {
  const parent = img.parentElement;
  if (!parent || parent.tagName !== "PICTURE") return [];
  return [...parent.querySelectorAll("source")].map((s) => s.getAttribute("srcset") ?? "");
}

/** Mejor URL y ancho conocido de un <img> (srcset > lazy > src). */
function imageSource(img: Element, base: string): { url: string; width: number } | null {
  const srcsets = [img.getAttribute("srcset"), ...LAZY_SRCSET_ATTRS.map((a) => img.getAttribute(a)), ...pictureSources(img)];
  let best: SrcsetEntry | null = null;
  for (const s of srcsets) {
    const e = bestFromSrcset(s, base);
    if (e && (!best || e.score > best.score)) best = e;
  }
  const width = best && best.score < X_DESCRIPTOR_SCALE ? best.score : 0;
  if (best) return { url: best.url, width };
  const lazy = LAZY_ATTRS.map((a) => resolveImageUrl(img.getAttribute(a), base)).find(Boolean);
  const direct = lazy ?? resolveImageUrl((img as HTMLImageElement).currentSrc || img.getAttribute("src"), base);
  return direct ? { url: direct, width: 0 } : null;
}

function linkedImage(img: Element, base: string): string | null {
  const a = img.closest("a[href]");
  const href = a?.getAttribute("href") ?? "";
  return IMAGE_EXT.test(href) ? resolveImageUrl(href, base) : null;
}

function add(map: Map<string, ImageCandidate>, c: ImageCandidate): void {
  const prev = map.get(c.url);
  if (!prev) return void map.set(c.url, c);
  const kind = KIND_RANK[c.kind] > KIND_RANK[prev.kind] ? c.kind : prev.kind;
  map.set(c.url, {
    ...prev,
    kind,
    width: Math.max(prev.width, c.width),
    height: Math.max(prev.height, c.height),
    alt: prev.alt || c.alt,
    el: prev.el ?? c.el,
  });
}

function addImgElements(doc: Document, base: string, map: Map<string, ImageCandidate>): void {
  for (const img of doc.querySelectorAll("img")) {
    const alt = img.getAttribute("alt") ?? "";
    const src = imageSource(img, base);
    const width = dimension(img, "naturalWidth", "width");
    const height = dimension(img, "naturalHeight", "height");
    if (src) add(map, { url: src.url, width: Math.max(src.width, width), height: src.width ? 0 : height, kind: "img", alt, el: img });
    const linked = linkedImage(img, base);
    if (linked) add(map, { url: linked, width: 0, height: 0, kind: "link", alt, el: img });
  }
}

function addBackgrounds(doc: Document, base: string, map: Map<string, ImageCandidate>): void {
  const view = doc.defaultView;
  if (!view) return;
  const all = doc.body ? doc.body.querySelectorAll("*") : [];
  let scanned = 0;
  for (const el of all) {
    if (++scanned > BACKGROUND_SCAN_LIMIT) break;
    const bg = view.getComputedStyle(el).backgroundImage;
    if (!bg || bg === "none") continue;
    for (const raw of backgroundUrls(bg)) {
      const url = resolveImageUrl(raw, base);
      if (!url) continue;
      const rect = el.getBoundingClientRect();
      add(map, { url, width: Math.round(rect.width), height: Math.round(rect.height), kind: "background", alt: "", el });
    }
  }
}

function addMeta(doc: Document, base: string, map: Map<string, ImageCandidate>): void {
  const sel = 'meta[property^="og:image"], meta[name="twitter:image"], meta[name="twitter:image:src"], meta[itemprop="image"], link[rel="image_src"], link[itemprop="image"]';
  for (const m of doc.querySelectorAll(sel)) {
    const raw = m.getAttribute("content") ?? m.getAttribute("href");
    const url = resolveImageUrl(raw, base);
    if (url) add(map, { url, width: 0, height: 0, kind: "meta", alt: "" });
  }
}

function addJsonLd(doc: Document, base: string, map: Map<string, ImageCandidate>): void {
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const found: string[] = [];
    try {
      jsonLdImages(JSON.parse(s.textContent ?? ""), found);
    } catch {
      continue;
    }
    for (const raw of found) {
      const url = resolveImageUrl(raw, base);
      if (url) add(map, { url, width: 0, height: 0, kind: "jsonld", alt: "" });
    }
  }
}

function isTooSmall(c: ImageCandidate): boolean {
  if (c.kind === "meta" || c.kind === "jsonld" || c.kind === "link") return false;
  return c.width > 0 && c.height > 0 && Math.min(c.width, c.height) < MIN_SIDE_PX;
}

/** Todas las imágenes candidatas de la página, las más grandes primero. */
export function collectImages(doc: Document, base: string = doc.baseURI): ImageCandidate[] {
  const map = new Map<string, ImageCandidate>();
  addImgElements(doc, base, map);
  addBackgrounds(doc, base, map);
  addMeta(doc, base, map);
  addJsonLd(doc, base, map);
  const area = (c: ImageCandidate): number => (c.height ? c.width * c.height : c.width * c.width);
  return [...map.values()]
    .filter((c) => !isTooSmall(c))
    .sort((a, b) => area(b) - area(a))
    .slice(0, MAX_CANDIDATES);
}

/** Candidato asociado a un elemento clicado (la imagen o un ancestro con fondo). */
export function candidateForElement(cands: ImageCandidate[], target: Element | null): ImageCandidate | null {
  for (let el: Element | null = target; el; el = el.parentElement) {
    const found = cands.filter((c) => c.el === el).sort((a, b) => KIND_RANK[b.kind] - KIND_RANK[a.kind]);
    if (found[0]) return found[0];
  }
  return null;
}
