export interface AnimatedMetricSpec {
  value: number;
  format: (n: number) => string;
  signed?: boolean;
}

export function formatInteger(n: number): string {
  return String(Math.round(n));
}

function decimalsOf(raw: string): number {
  const dot = raw.indexOf(".");
  return dot === -1 ? 0 : raw.length - dot - 1;
}

/** Counter spec that keeps the decimal places of the API string (e.g. "12.50"). */
export function decimalMetric(raw: string): AnimatedMetricSpec | undefined {
  const value = Number(raw);
  if (!Number.isFinite(value)) return undefined;
  const places = decimalsOf(raw);
  return { value, format: (n) => n.toFixed(places) };
}

/** Signed percentage counter ("+12.5%" keeps the API precision, colour follows the sign). */
export function percentMetric(raw: string | number): AnimatedMetricSpec | undefined {
  const text = String(raw);
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  const places = decimalsOf(text);
  return { value, format: (n) => `${n.toFixed(places)}%`, signed: true };
}

/** Appends a suffix (currency code) to every formatted value of a spec. */
export function withSuffix(
  spec: AnimatedMetricSpec | undefined,
  suffix: string,
): AnimatedMetricSpec | undefined {
  if (!spec) return undefined;
  return { ...spec, format: (n) => `${spec.format(n)} ${suffix}` };
}

/** Same as `decimalMetric` but colour/arrow follow the sign (profit and loss). */
export function signedDecimalMetric(raw: string): AnimatedMetricSpec | undefined {
  const spec = decimalMetric(raw);
  return spec ? { ...spec, signed: true } : undefined;
}
