/** Syntactic link classification (mirror of backend ``core/links.py``; never fetches anything). */
import type { LinkKind, LinkProvider } from "../types/maintenance";

export interface LinkInfo {
  provider: LinkProvider;
  videoId: string | null;
  suggestedKind: LinkKind;
  host: string;
}

export const LINK_KINDS: LinkKind[] = ["manual", "diagram", "video", "purchase", "other"];

const YOUTUBE_HOSTS = new Set([
  "youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be",
  "youtube-nocookie.com", "www.youtube-nocookie.com",
]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);
const STORE_LABELS = [
  "amazon", "mercadolibre", "mercadolivre", "ebay", "aliexpress", "temu", "walmart",
  "bestbuy", "etsy", "newegg", "digikey", "mouser", "farnell", "banggood",
];
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const MANUAL = /manual|handbook|instruction|guia|guía/i;
const DIAGRAM = /diagram|schematic|esquema|wiring|pinout/i;

function youtubeId(host: string, url: URL): string | null {
  const segments = url.pathname.split("/").filter(Boolean);
  let candidate: string | null = null;
  if (host.endsWith("youtu.be")) candidate = segments[0] ?? null;
  else if (url.pathname.startsWith("/watch")) candidate = url.searchParams.get("v");
  else if (segments.length >= 2 && ["shorts", "embed", "live", "v"].includes(segments[0] ?? "")) {
    candidate = segments[1] ?? null;
  }
  return candidate && YOUTUBE_ID.test(candidate) ? candidate : null;
}

function webKind(host: string, path: string): LinkKind {
  if (host.split(".").some((l) => STORE_LABELS.includes(l))) return "purchase";
  if (path.toLowerCase().endsWith(".pdf") || MANUAL.test(path)) return "manual";
  return DIAGRAM.test(path) ? "diagram" : "other";
}

/** Returns ``null`` when the text is not a valid http(s) URL. */
export function classifyUrl(raw: string): LinkInfo | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) return null;
  const host = url.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) {
    return { provider: "youtube", videoId: youtubeId(host, url), suggestedKind: "video", host };
  }
  if (VIMEO_HOSTS.has(host)) return { provider: "vimeo", videoId: null, suggestedKind: "video", host };
  return { provider: "web", videoId: null, suggestedKind: webKind(host, url.pathname), host };
}

/** Privacy-friendly embed URL (youtube-nocookie); only used after an explicit click. */
export function youtubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`;
}
