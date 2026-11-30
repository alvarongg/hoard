// Ajustes en chrome.storage.local. El token vive SOLO acá (lo lee el service worker).
import { BACKEND_URL } from "./origins";

export interface Settings {
  backendUrl: string;
  token: string;
  paused: boolean;
}

const KEYS = ["backendUrl", "token", "paused"] as const;

/** Quita espacios y barras finales; un `/api` final también (el cliente lo agrega). */
export function normalizeBackend(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/api$/, "");
}

/** Deja solo caracteres válidos (evita pegados con comillas o espacios invisibles). */
export function cleanToken(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, "");
}

export async function getSettings(): Promise<Settings> {
  const s = (await chrome.storage.local.get([...KEYS])) as Partial<Settings>;
  return {
    backendUrl: normalizeBackend(s.backendUrl || BACKEND_URL),
    token: cleanToken(s.token ?? ""),
    paused: Boolean(s.paused),
  };
}

export async function setSettings(patch: Partial<Settings>): Promise<void> {
  const out: Partial<Settings> = {};
  if (patch.backendUrl !== undefined) out.backendUrl = normalizeBackend(patch.backendUrl);
  if (patch.token !== undefined) out.token = cleanToken(patch.token);
  if (patch.paused !== undefined) out.paused = patch.paused;
  await chrome.storage.local.set(out);
}
