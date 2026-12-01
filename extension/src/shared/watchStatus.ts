// Estado visible de cada watch y del ciclo (lógica pura, sin Chrome).
import type { Watch } from "@/types";

export const ERROR_RETRY_MS = 30 * 60_000;
export const CYCLE_MINUTES = 5;

export type WatchState = "paused" | "no_permission" | "pending" | "error" | "ok";

export interface WatchStatusView {
  state: WatchState;
  label: string;
  /** Motivo del error o aviso (vacío si no aplica). */
  reason: string;
  lastText: string;
  nextText: string;
}

function fmtTime(ms: number, now: number): string {
  const d = new Date(ms);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? hm : `${d.toLocaleDateString("es-AR")} ${hm}`;
}

/** Momento (ms) en que el watch vuelve a estar vencido; null si no hay lectura previa o está pausado. */
export function nextCheckMs(w: Watch): number | null {
  if (!w.enabled || !w.last_checked_at) return null;
  const full = w.interval_minutes * 60_000;
  const wait = w.last_status === "error" ? Math.min(full, ERROR_RETRY_MS) : full;
  return Date.parse(w.last_checked_at) + wait;
}

export function describeWatch(w: Watch, now: number, hasPermission: boolean): WatchStatusView {
  const lastText = w.last_checked_at ? `Último escaneo: ${fmtTime(Date.parse(w.last_checked_at), now)}` : "Todavía no se escaneó";
  const next = nextCheckMs(w);
  const soon = `Próximo: en el próximo ciclo (≤${CYCLE_MINUTES} min)`;
  let nextText = soon;
  if (!w.enabled) nextText = "Pausado";
  else if (next !== null && next > now && !w.due) nextText = `Próximo: ${fmtTime(next, now)}`;
  const base = { lastText, nextText };
  if (!w.enabled) return { ...base, state: "paused", label: "Pausado", reason: "" };
  if (!hasPermission) {
    return { ...base, state: "no_permission", label: "Falta permiso del sitio", reason: `Permití ${w.domain} para que la extensión pueda abrirlo.` };
  }
  if (!w.last_checked_at) return { ...base, state: "pending", label: "Pendiente de primer escaneo", reason: "" };
  if (w.last_status === "error") return { ...base, state: "error", label: "Error", reason: w.last_error ?? "motivo desconocido" };
  return { ...base, state: "ok", label: "OK", reason: "" };
}

export interface BadgeInput {
  linked: boolean;
  pendingAlta: boolean;
  missingPermissions: number;
  errors: number;
  apiError: boolean;
}

/** Texto y color del badge del ícono: lo más urgente primero. */
export function computeBadge(i: BadgeInput): { text: string; color: string } {
  if (!i.linked || i.apiError) return { text: "!", color: "#c0392b" };
  if (i.missingPermissions > 0) return { text: String(i.missingPermissions), color: "#c0392b" };
  if (i.errors > 0) return { text: String(i.errors), color: "#d35400" };
  if (i.pendingAlta) return { text: "1", color: "#d4a017" };
  return { text: "", color: "#d4a017" };
}

export function originOf(url: string): string {
  return `${new URL(url).origin}/*`;
}
