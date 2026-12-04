import { formatCurrency } from "../../lib/money";
import { formatDate, formatDateTime } from "../../lib/format";

export function usd(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : formatCurrency(value, "USD");
}

export function ars(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : formatCurrency(value, "ARS");
}

export function money(value: number | null | undefined, currency: string | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return formatCurrency(value, currency || "USD");
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)} %`;
}

/** Locale-aware date/time of an API timestamp (naive UTC strings are read as UTC). */
export function when(iso: string | null | undefined, lang: string): string {
  return formatDateTime(iso, lang);
}

export function day(iso: string | null | undefined, lang: string): string {
  return formatDate(iso, lang);
}
