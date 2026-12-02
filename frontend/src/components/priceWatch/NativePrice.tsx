import { useTranslation } from "react-i18next";
import { formatCurrency } from "../../lib/money";

interface NativePriceProps {
  amount: number | string | null | undefined;
  currency: string | null | undefined;
  /** Stored equivalents (only shown when the server had an exchange rate). */
  priceUsd?: number | string | null;
  priceArs?: number | string | null;
  assumed?: boolean;
}

const NUMBER_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

/** The price as read, in its own currency; never hidden. Conversions only when they exist. */
export function NativePrice({ amount, currency, priceUsd, priceArs, assumed }: NativePriceProps) {
  const { t } = useTranslation();
  if (amount == null || amount === "" || Number.isNaN(Number(amount))) return <span>—</span>;
  const value = Number(amount);
  if (!currency) {
    return (
      <span>
        {NUMBER_FORMAT.format(value)}{" "}
        <span className="text-xs text-content-muted">({t("priceWatch.currency.undefinedShort")})</span>
      </span>
    );
  }
  const equivalent =
    currency === "USD" ? priceArs : priceUsd;
  const equivalentCurrency = currency === "USD" ? "ARS" : "USD";
  return (
    <span title={assumed ? t("priceWatch.currency.assumedTitle") : undefined}>
      {formatCurrency(value, currency)}
      {assumed && <span aria-hidden="true">*</span>}
      {equivalent != null && currency !== equivalentCurrency && (
        <span className="ml-1 text-xs text-content-muted">
          ≈ {formatCurrency(Number(equivalent), equivalentCurrency)}
        </span>
      )}
    </span>
  );
}
