import type { FxPoint, FxSide } from "../types/fx";

/** Rate (ARS per USD) valid on ``date``: same day, else the closest earlier day, else the first known. */
export function rateOn(series: FxPoint[], date: string, side: FxSide): number | null {
  if (series.length === 0) return null;
  const value = (p: FxPoint) => (side === "sell" ? p.sell : p.buy);
  // series is ascending by date; binary search for the last point <= date.
  let lo = 0;
  let hi = series.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const point = series[mid];
    if (point && point.date <= date) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const start = found === -1 ? 0 : found;
  for (let i = start; i >= 0; i--) {
    const v = value(series[i] as FxPoint);
    if (v != null) return v;
  }
  for (let i = start + 1; i < series.length; i++) {
    const v = value(series[i] as FxPoint);
    if (v != null) return v;
  }
  return null;
}

export interface Converted {
  usd: number | null;
  ars: number | null;
  rate: number | null;
}

/** Convert an amount to USD and ARS; other currencies stay unconverted. */
export function convertAmount(
  amount: number,
  currency: string,
  date: string,
  series: FxPoint[],
  side: FxSide,
): Converted {
  const rate = rateOn(series, date, side);
  const cur = currency.toUpperCase();
  if (cur === "USD") return { usd: amount, ars: rate ? amount * rate : null, rate };
  if (cur === "ARS") return { usd: rate ? amount / rate : null, ars: amount, rate };
  return { usd: null, ars: null, rate };
}

export function formatCurrency(value: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "ARS" || currency === "JPY" ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

/** Percentage change between two numbers; null when the base is 0. */
export function pctChange(from: number, to: number): number | null {
  return from === 0 ? null : ((to - from) / from) * 100;
}
