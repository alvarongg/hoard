import i18n from "i18next";

const LOCALES: Record<string, string> = {
  es: "es-AR",
  en: "en-GB",
  pt: "pt-BR",
  fr: "fr-FR",
  de: "de-DE",
};
const NAIVE_TIMESTAMP_UTC_SUFFIX = "Z";
const DATE_ONLY_LENGTH = 10;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const EMPTY_VALUE = "—";

export function resolveLocale(language?: string): string {
  const code = (language ?? i18n.language ?? "en").slice(0, 2).toLowerCase();
  return LOCALES[code] ?? "en-GB";
}

/** Parses an API date: "YYYY-MM-DD" as local midnight, naive timestamps as UTC. */
export function parseApiDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  let text = value;
  if (text.length === DATE_ONLY_LENGTH) text = `${text}T00:00:00`;
  else if (!/[zZ]|[+-]\d\d:?\d\d$/.test(text)) text = `${text}${NAIVE_TIMESTAMP_UTC_SUFFIX}`;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | Date | null | undefined, language?: string): string {
  const date = parseApiDate(value);
  if (!date) return EMPTY_VALUE;
  return new Intl.DateTimeFormat(resolveLocale(language), {
    day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date);
}

export function formatShortDate(value: string | Date | null | undefined, language?: string): string {
  const date = parseApiDate(value);
  if (!date) return EMPTY_VALUE;
  return new Intl.DateTimeFormat(resolveLocale(language), {
    day: "2-digit", month: "2-digit",
  }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined, language?: string): string {
  const date = parseApiDate(value);
  if (!date) return EMPTY_VALUE;
  return new Intl.DateTimeFormat(resolveLocale(language), {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
}

export function formatRelative(value: string | Date | null | undefined, language?: string): string {
  const date = parseApiDate(value);
  if (!date) return EMPTY_VALUE;
  const rtf = new Intl.RelativeTimeFormat(resolveLocale(language), { numeric: "auto" });
  const diff = date.getTime() - Date.now();
  if (Math.abs(diff) < DAY_MS) return rtf.format(Math.round(diff / MINUTE_MS), "minute");
  return rtf.format(Math.round(diff / DAY_MS), "day");
}

export function formatNumber(value: number | null | undefined, language?: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return EMPTY_VALUE;
  return new Intl.NumberFormat(resolveLocale(language)).format(value);
}

/** Date with the month spelled out in short text ("10 nov 2036"), unambiguous across locales. */
export function formatDateMedium(value: string | Date | null | undefined, language?: string): string {
  const date = parseApiDate(value);
  if (!date) return EMPTY_VALUE;
  return new Intl.DateTimeFormat(resolveLocale(language), {
    day: "numeric", month: "short", year: "numeric",
  }).format(date);
}

/** "—" for an amount that is missing or zero (no price known), otherwise the amount with its currency. */
export function amountOrDash(amount: string | number | null | undefined, currency?: string): string {
  const numeric = Number(amount);
  if (amount === null || amount === undefined || amount === "" || !Number.isFinite(numeric) || numeric === 0) {
    return EMPTY_VALUE;
  }
  return currency ? `${amount} ${currency}` : String(amount);
}

/** A profit/loss figure, or "—" when it is zero and no ROI backs it (the data is missing, not zero). */
export function pnlOrDash(pnl: string | null | undefined, roi: string | null | undefined): string {
  const isZero = !Number.isFinite(Number(pnl)) || Number(pnl) === 0;
  return isZero && (roi === null || roi === undefined) ? EMPTY_VALUE : String(pnl);
}

/** Country name in the UI language from an ISO 3166-1 alpha-2 code; the code itself if unknown. */
export function formatCountryName(code: string | null | undefined, language?: string): string {
  if (!code) return EMPTY_VALUE;
  try {
    const names = new Intl.DisplayNames([resolveLocale(language)], { type: "region" });
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
