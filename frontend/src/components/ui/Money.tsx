import { useFx } from "../../hooks/useFx";
import { formatDate } from "../../lib/format";
import { formatCurrency } from "../../lib/money";

interface MoneyProps {
  amount: number | string | null | undefined;
  currency: string;
  /** ISO date the price refers to (defaults to today). */
  date?: string;
  className?: string;
}

/**
 * A price shown in USD and/or ARS according to the user's display setting.
 * The original amount is always visible; the conversion uses the exchange
 * rate of the price's own date so old prices are not distorted by today's rate.
 */
export function Money({ amount, currency, date, className }: MoneyProps) {
  const { display, convert, settings, ready } = useFx();
  if (amount === null || amount === undefined || amount === "") return null;
  const value = Number(amount);
  if (Number.isNaN(value)) return null;

  const original = formatCurrency(value, currency);
  const conv = ready ? convert(value, currency, date) : { usd: null, ars: null, rate: null };
  const cur = currency.toUpperCase();

  let primary = original;
  let secondary: string | null = null;
  if (conv.usd !== null && conv.ars !== null) {
    if (display === "usd") primary = formatCurrency(conv.usd, "USD");
    else if (display === "ars") primary = formatCurrency(conv.ars, "ARS");
    else secondary = formatCurrency(cur === "USD" ? conv.ars : conv.usd, cur === "USD" ? "ARS" : "USD");
  }
  const title =
    conv.rate !== null
      ? `${settings.rateType} (${settings.side}) ${conv.rate.toLocaleString()} · ${formatDate(date ?? new Date())}`
      : undefined;

  return (
    <span className={className} title={title}>
      <span>{primary}</span>
      {secondary && <span className="ml-1 text-xs text-content-muted">≈ {secondary}</span>}
    </span>
  );
}
