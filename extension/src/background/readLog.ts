// Registro de las últimas lecturas (chrome.storage.local), visible en Opciones.
import type { ReadLogEntry } from "@/types";

export const MAX_LOG_ENTRIES = 50;
const LOG_KEY = "readLog";

/** Agrega al principio y recorta a MAX_LOG_ENTRIES (puro). */
export function appendLog(log: ReadLogEntry[], entry: ReadLogEntry, max = MAX_LOG_ENTRIES): ReadLogEntry[] {
  return [entry, ...log].slice(0, max);
}

export async function loadLog(): Promise<ReadLogEntry[]> {
  const r = await chrome.storage.local.get(LOG_KEY);
  return (r[LOG_KEY] as ReadLogEntry[] | undefined) ?? [];
}

export async function pushLog(entry: ReadLogEntry): Promise<void> {
  await chrome.storage.local.set({ [LOG_KEY]: appendLog(await loadLog(), entry) });
}
