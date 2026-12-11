/**
 * Converting an amount when the user changes its currency. The app only keeps a
 * USD/ARS exchange rate (see FxService), so only that pair can be converted.
 */

export function canConvert(from: string, to: string, arsPerUsd: number | null): boolean {
  if (!arsPerUsd || arsPerUsd <= 0) return false;
  const pair = new Set([from.toUpperCase(), to.toUpperCase()]);
  return pair.size === 2 && pair.has("USD") && pair.has("ARS");
}

/** Converted amount rounded to cents, or null when the pair or rate is unavailable. */
export function convertBetween(
  amount: number,
  from: string,
  to: string,
  arsPerUsd: number | null,
): number | null {
  if (!canConvert(from, to, arsPerUsd) || !arsPerUsd) return null;
  const converted = from.toUpperCase() === "USD" ? amount * arsPerUsd : amount / arsPerUsd;
  return Math.round(converted * 100) / 100;
}
