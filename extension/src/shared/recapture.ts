// Lógica pura de la recaptura (sin Chrome ni DOM): campos, borradores y parche a guardar.
import { buildPatch } from "./watchEdit";
import type { FieldName, FieldSelector, NumberFormat, Selectors, Watch, WatchPatch } from "@/types";

/** "name" | "price" | "stock" | "extra:<clave>" */
export type RecaptureFieldId = string;

export const BASE_FIELDS: readonly FieldName[] = ["name", "price", "stock"];
const EXTRA_PREFIX = "extra:";
const FIELD_ID_RE = /^(name|price|stock|extra:[A-Za-z0-9_-]{1,30})$/;

export function isFieldId(v: unknown): v is RecaptureFieldId {
  return typeof v === "string" && FIELD_ID_RE.test(v);
}

export function extraKeyOf(id: RecaptureFieldId): string | null {
  return id.startsWith(EXTRA_PREFIX) ? id.slice(EXTRA_PREFIX.length) : null;
}

/** Campos a mostrar: nombre, precio y stock siempre; los extras solo si el watch los tiene (no PriceCharting). */
export function fieldsOf(selectors: Selectors): RecaptureFieldId[] {
  const extras = selectors.adapter === "pricecharting" ? [] : Object.keys(selectors.extra ?? {});
  return [...BASE_FIELDS, ...extras.map((k) => `${EXTRA_PREFIX}${k}`)];
}

export function selectorOf(selectors: Selectors, id: RecaptureFieldId): FieldSelector | undefined {
  const key = extraKeyOf(id);
  return key ? selectors.extra?.[key] : selectors[id as FieldName];
}

/** Aplica los borradores (selectores marcados) sobre los selectores actuales. */
export function applyDrafts(selectors: Selectors, drafts: Record<RecaptureFieldId, FieldSelector | null | undefined>): Selectors {
  let next: Selectors = { ...selectors, ...(selectors.extra ? { extra: { ...selectors.extra } } : {}) };
  for (const [id, draft] of Object.entries(drafts)) {
    if (!draft) continue;
    const key = extraKeyOf(id);
    if (key) next = { ...next, extra: { ...(next.extra ?? {}), [key]: draft } };
    else next = { ...next, [id as FieldName]: draft };
  }
  return next;
}

export type FieldStatus = "ok" | "unset" | "broken";

/** Estado de un campo: sin selector, selector que ya no lee, o configurado y leyendo. */
export function fieldStatus(hasSelector: boolean, value: string): FieldStatus {
  if (!hasSelector) return "unset";
  return value ? "ok" : "broken";
}

export interface RecaptureForm {
  drafts: Record<RecaptureFieldId, FieldSelector | null | undefined>;
  currency: string;
  numberFormat: NumberFormat;
  stockRegex: string;
  /** URL nueva (la de la pestaña) o vacío para conservar la guardada. */
  url?: string;
}

export type RecapturePatchResult = { ok: true; patch: WatchPatch } | { ok: false; error: string };

/** Arma el PUT de la recaptura reutilizando las validaciones de la edición del popup. */
export function buildRecapturePatch(watch: Watch, form: RecaptureForm): RecapturePatchResult {
  const selectors = applyDrafts(watch.selectors, form.drafts);
  const changed = JSON.stringify(selectors) !== JSON.stringify(watch.selectors);
  return buildPatch(watch, {
    url: form.url?.trim() || watch.url,
    label: watch.label ?? "",
    interval: watch.interval_minutes,
    currency: form.currency,
    numberFormat: form.numberFormat,
    stockRegex: form.stockRegex,
    selectorsJson: changed ? JSON.stringify(selectors) : "",
  });
}

/** Etiqueta corta del elemento (para el resaltado): tag#id.clase 120×30. */
export function describeElement(tag: string, id: string, classes: string[], width: number, height: number): string {
  const idPart = id ? `#${id}` : "";
  const cls = classes.slice(0, 2).map((c) => `.${c}`).join("");
  return `${tag}${idPart}${cls} ${Math.round(width)}×${Math.round(height)}`;
}

/** Validación del mensaje externo/interno de inicio de recaptura. */
export interface RecaptureRequest {
  watchId: string;
  url?: string;
  field?: RecaptureFieldId;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_URL = 2000;

export function parseRecaptureRequest(msg: unknown): { ok: true; value: RecaptureRequest } | { ok: false; detail: string } {
  if (!msg || typeof msg !== "object") return { ok: false, detail: "mensaje inválido" };
  const m = msg as { watchId?: unknown; url?: unknown; field?: unknown };
  if (typeof m.watchId !== "string" || !UUID_RE.test(m.watchId)) return { ok: false, detail: "watchId inválido" };
  const value: RecaptureRequest = { watchId: m.watchId.toLowerCase() };
  if (m.url !== undefined && m.url !== "") {
    if (typeof m.url !== "string" || m.url.length > MAX_URL || !/^https?:\/\//i.test(m.url)) return { ok: false, detail: "url inválida" };
    try {
      new URL(m.url);
    } catch {
      return { ok: false, detail: "url inválida" };
    }
    value.url = m.url;
  }
  if (m.field !== undefined && m.field !== "") {
    if (!isFieldId(m.field)) return { ok: false, detail: "campo inválido" };
    value.field = m.field;
  }
  return { ok: true, value };
}
