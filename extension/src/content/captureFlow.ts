// Estado puro de la captura de imágenes (selección y resumen de resultados).
import type { CaptureOutcome } from "@/background/imageUpload";

export interface CaptureSelection {
  /** URLs elegidas, en el orden en que se marcaron. */
  urls: string[];
}

export function initialSelection(preselected: string[] = []): CaptureSelection {
  return { urls: [...new Set(preselected)] };
}

export function toggle(sel: CaptureSelection, url: string): CaptureSelection {
  return sel.urls.includes(url) ? { urls: sel.urls.filter((u) => u !== url) } : { urls: [...sel.urls, url] };
}

export const isSelected = (sel: CaptureSelection, url: string): boolean => sel.urls.includes(url);

export interface CaptureSummary {
  sent: number;
  duplicates: number;
  failed: number;
}

export function summarize(results: CaptureOutcome[]): CaptureSummary {
  const s: CaptureSummary = { sent: 0, duplicates: 0, failed: 0 };
  for (const r of results) {
    if (r.ok) s.sent++;
    else if (r.kind === "duplicate") s.duplicates++;
    else s.failed++;
  }
  return s;
}

export function summaryText(s: CaptureSummary): string {
  const parts = [`${s.sent} enviada${s.sent === 1 ? "" : "s"}`];
  if (s.duplicates) parts.push(`${s.duplicates} repetida${s.duplicates === 1 ? "" : "s"}`);
  if (s.failed) parts.push(`${s.failed} con error`);
  return parts.join(", ");
}
