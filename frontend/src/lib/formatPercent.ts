/** Percentage formatting shared by every ROI/gain figure: Intl, 1 decimal, explicit sign. */

export type PercentTrend = "up" | "down" | "flat";

export function toPercentNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** "+12.5%", "-3.0%", "0.0%" in the given locale; null when the value is unknown. */
export function formatPercent(
  value: string | number | null | undefined,
  locale?: string,
): string | null {
  const parsed = toPercentNumber(value);
  if (parsed === null) return null;
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(parsed / 100);
}

export function percentTrend(value: string | number | null | undefined): PercentTrend | null {
  const parsed = toPercentNumber(value);
  if (parsed === null) return null;
  if (Math.abs(parsed) < 0.05) return "flat";
  return parsed > 0 ? "up" : "down";
}
