// Edición de un watch ya creado: valida el formulario y arma el PATCH (lógica pura, sin Chrome).
import type { FieldName, FieldSelector, NumberFormat, Selectors, StockPattern, Watch, WatchPatch } from "@/types";

export const CURRENCY_CHOICES = ["", "ARS", "USD", "EUR", "GBP", "BRL", "MXN", "CLP", "COP", "UYU", "JPY", "CAD", "AUD"];
export const NUMBER_FORMAT_CHOICES: [NumberFormat, string][] = [
  ["auto", "Separadores: auto"],
  ["eu", "1.234,56 (coma decimal)"],
  ["us", "1,234.56 (punto decimal)"],
];
export const MIN_INTERVAL_MINUTES = 15;
const MAX_REGEX = 200;

export interface EditForm {
  url: string;
  label: string;
  interval: number;
  currency: string;
  numberFormat: NumberFormat;
  stockRegex: string;
  /** Selectores a mano (JSON). Vacío: se conservan los actuales. */
  selectorsJson?: string;
}

export type BuildResult = { ok: true; patch: WatchPatch } | { ok: false; error: string };

/** ¿La regex compila y entra en el límite del backend? Devuelve el motivo si no. */
export function regexProblem(source: string): string {
  if (!source) return "";
  if (source.length > MAX_REGEX) return `La regex supera ${MAX_REGEX} caracteres.`;
  try {
    new RegExp(source.replace(/\(\?P</g, "(?<"), "i"); // el backend usa sintaxis Python
    return "";
  } catch (e) {
    return `Regex inválida: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/** Solo manda lo que cambió respecto del watch actual. */
export function buildPatch(watch: Watch, form: EditForm): BuildResult {
  const patch: WatchPatch = {};
  const url = form.url.trim();
  if (url && url !== watch.url) {
    if (!/^https?:\/\//i.test(url) || url.length > 2000) return { ok: false, error: "La URL debe ser http(s)." };
    patch.url = url;
  }
  if (form.label.trim() !== (watch.label ?? "")) patch.label = form.label.trim();
  if (form.interval !== watch.interval_minutes) {
    if (!Number.isFinite(form.interval) || form.interval < MIN_INTERVAL_MINUTES) {
      return { ok: false, error: `El intervalo mínimo es ${MIN_INTERVAL_MINUTES} minutos.` };
    }
    patch.interval_minutes = Math.round(form.interval);
  }
  const currency = form.currency.trim().toUpperCase();
  if (currency !== (watch.currency_override ?? "")) {
    if (currency && !/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "La moneda es un código de 3 letras (ISO)." };
    patch.currency_override = currency;
  }
  if (form.numberFormat !== (watch.number_format ?? "auto")) patch.number_format = form.numberFormat;

  const selectors = selectorsFromForm(watch, form);
  if (!selectors.ok) return selectors;
  if (selectors.value) patch.selectors = selectors.value;
  return Object.keys(patch).length ? { ok: true, patch } : { ok: false, error: "No hay cambios para guardar." };
}

function selectorsFromForm(watch: Watch, form: EditForm): { ok: true; value: Selectors | null } | { ok: false; error: string } {
  let next: Selectors = watch.selectors;
  let changed = false;
  if (form.selectorsJson?.trim()) {
    try {
      const parsed: unknown = JSON.parse(form.selectorsJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("debe ser un objeto");
      next = parsed as Selectors;
      changed = JSON.stringify(next) !== JSON.stringify(watch.selectors);
    } catch (e) {
      return { ok: false, error: `Selectores: JSON inválido (${e instanceof Error ? e.message : String(e)}).` };
    }
  }
  const problem = regexProblem(form.stockRegex.trim());
  if (problem) return { ok: false, error: problem };
  const current = next.stock_pattern?.regex ?? "";
  if (form.stockRegex.trim() !== current) {
    const rest: Selectors = { ...next };
    delete rest.stock_pattern;
    next = form.stockRegex.trim() ? { ...rest, stock_pattern: { ...(next.stock_pattern ?? {}), regex: form.stockRegex.trim() } as StockPattern } : rest;
    changed = true;
  }
  return { ok: true, value: changed ? next : null };
}

/** Reemplaza el selector de UN campo conservando el resto (resultado del modo "elegir elemento"). */
export function withPickedField(selectors: Selectors, field: FieldName, picked: FieldSelector): Selectors {
  return { ...selectors, [field]: picked };
}
