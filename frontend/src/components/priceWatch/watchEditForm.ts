import type {
  FieldSelector,
  ItemCompleteness,
  ItemCondition,
  NumberFormat,
  PriceWatch,
  StockPattern,
  StockStatus,
  WatchEditPatch,
  WatchSelectors,
} from "../../types/priceWatch";

export const MIN_INTERVAL_MINUTES = 15;
export const MAX_REGEX_LENGTH = 200;
export const EDITABLE_FIELDS = ["name", "price", "stock"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export const CURRENCY_OPTIONS = [
  "ARS", "USD", "EUR", "GBP", "BRL", "MXN", "CLP", "COP", "UYU", "JPY", "CAD", "AUD",
] as const;
export const NUMBER_FORMATS: NumberFormat[] = ["auto", "eu", "us"];
export const PATTERN_STATUSES: Exclude<StockStatus, "unknown">[] = [
  "in_stock", "low", "last_one", "out_of_stock", "preorder",
];

export interface SelectorFormState {
  css: string;
  xpath: string;
}

export interface EditFormState {
  url: string;
  label: string;
  intervalMinutes: string;
  currencyOverride: string;
  numberFormat: NumberFormat;
  itemCondition: ItemCondition | "";
  itemCompleteness: ItemCompleteness | "";
  fields: Record<EditableField, SelectorFormState>;
  regex: string;
  regexStatus: "" | Exclude<StockStatus, "unknown">;
  regexGroup: string;
}

export type BuildResult =
  | { ok: true; patch: WatchEditPatch }
  | { ok: false; errorKey: string };

function selectorState(selectors: WatchSelectors, field: EditableField): SelectorFormState {
  const value = selectors[field];
  return { css: value?.css ?? "", xpath: value?.xpath ?? "" };
}

export function formFromWatch(watch: PriceWatch): EditFormState {
  const selectors = watch.selectors as WatchSelectors;
  const pattern = selectors.stockPattern;
  return {
    url: watch.url,
    label: watch.label ?? "",
    intervalMinutes: String(watch.intervalMinutes),
    currencyOverride: watch.currencyOverride ?? "",
    numberFormat: watch.numberFormat ?? "auto",
    itemCondition: watch.itemCondition ?? "",
    itemCompleteness: watch.itemCompleteness ?? "",
    fields: {
      name: selectorState(selectors, "name"),
      price: selectorState(selectors, "price"),
      stock: selectorState(selectors, "stock"),
    },
    regex: pattern?.regex ?? "",
    regexStatus: pattern?.status ?? "",
    regexGroup: pattern?.group !== undefined ? String(pattern.group) : "",
  };
}

export function regexError(source: string): boolean {
  if (!source) return false;
  if (source.length > MAX_REGEX_LENGTH) return true;
  try {
    new RegExp(source.replace(/\(\?P</g, "(?<"), "i"); // Python named groups
    return false;
  } catch {
    return true;
  }
}

/** The stock pattern the form describes (undefined when the regex is empty). */
export function patternFromForm(form: EditFormState): StockPattern | undefined {
  if (!form.regex.trim()) return undefined;
  const group = form.regexGroup.trim();
  return {
    regex: form.regex.trim(),
    ...(form.regexStatus ? { status: form.regexStatus } : {}),
    ...(group ? { group: /^\d+$/.test(group) ? Number(group) : group } : {}),
  };
}

/** A hand-edited selector invalidates the extension's derived fallback (css2) and fragility flag. */
function withoutDerived(selector: FieldSelector | undefined): FieldSelector {
  const rest: FieldSelector = { ...(selector ?? {}) };
  delete rest.css2;
  delete rest.fragile;
  return rest;
}

function nextSelectors(watch: PriceWatch, form: EditFormState): WatchSelectors {
  const original = watch.selectors as WatchSelectors;
  const next: WatchSelectors = { ...original };
  const initial = formFromWatch(watch);
  for (const field of EDITABLE_FIELDS) {
    const { css, xpath } = form.fields[field];
    const before = initial.fields[field];
    if (css === before.css && xpath === before.xpath) continue;
    if (!css.trim() && !xpath.trim()) delete next[field];
    else next[field] = { ...withoutDerived(next[field]), css: css.trim(), xpath: xpath.trim() };
  }
  const pattern = patternFromForm(form);
  if (JSON.stringify(pattern) === JSON.stringify(patternFromForm(initial))) return next;
  if (pattern) next.stockPattern = pattern;
  else delete next.stockPattern;
  return next;
}

/** Only what changed is sent, so untouched settings do not invalidate old readings. */
export function buildPatch(watch: PriceWatch, form: EditFormState): BuildResult {
  const patch: WatchEditPatch = {};
  const url = form.url.trim();
  if (!/^https?:\/\//i.test(url) || url.length > 2000) return { ok: false, errorKey: "priceWatch.edit.errors.url" };
  if (url !== watch.url) patch.url = url;
  if (form.label.trim() !== (watch.label ?? "")) patch.label = form.label.trim();
  const interval = Number(form.intervalMinutes);
  if (!Number.isInteger(interval) || interval < MIN_INTERVAL_MINUTES) {
    return { ok: false, errorKey: "priceWatch.edit.errors.interval" };
  }
  if (interval !== watch.intervalMinutes) patch.intervalMinutes = interval;
  if (form.currencyOverride !== (watch.currencyOverride ?? "")) patch.currencyOverride = form.currencyOverride;
  if (form.numberFormat !== (watch.numberFormat ?? "auto")) patch.numberFormat = form.numberFormat;
  if (form.itemCondition !== (watch.itemCondition ?? "")) patch.itemCondition = form.itemCondition;
  if (form.itemCompleteness !== (watch.itemCompleteness ?? "")) patch.itemCompleteness = form.itemCompleteness;
  if (regexError(form.regex.trim())) return { ok: false, errorKey: "priceWatch.edit.errors.regex" };
  const selectors = nextSelectors(watch, form);
  if (JSON.stringify(selectors) !== JSON.stringify(watch.selectors)) patch.selectors = selectors;
  return Object.keys(patch).length ? { ok: true, patch } : { ok: false, errorKey: "priceWatch.edit.errors.noChanges" };
}

/** Does saving this patch change what a reading means (old readings get hidden)? */
export function invalidatesReadings(patch: WatchEditPatch): boolean {
  return ["url", "selectors", "currencyOverride", "numberFormat"].some((key) => key in patch);
}
