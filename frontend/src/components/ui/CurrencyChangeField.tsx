import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFx } from "../../hooks/useFx";
import { canConvert, convertBetween } from "../../lib/currencyChange";
import { formatCurrency } from "../../lib/money";
import { CurrencySelect } from "./CurrencySelect";

interface CurrencyChangeFieldProps {
  label: string;
  /** Currency currently stored for the item. */
  currency: string;
  /** Amount in that currency; null/undefined when there is none to convert. */
  amount?: number | null;
  /** Called with the new currency and the amount to store (undefined = leave the amount as it is). */
  onChange: (next: { currency: string; amount?: number }) => void;
  id?: string;
  disabled?: boolean;
}

/**
 * Currency picker for one stored amount. Changing it only relabels the amount
 * (fixing "I entered the wrong currency"); the optional checkbox converts the
 * amount at the current rate instead (USD/ARS only: the only pair with a rate).
 */
export function CurrencyChangeField({
  label, currency, amount, onChange, id, disabled,
}: CurrencyChangeFieldProps) {
  const { t, i18n } = useTranslation();
  const { latestRate } = useFx();
  const [original] = useState(currency);
  const [convert, setConvert] = useState(false);
  const changed = currency.toUpperCase() !== original.toUpperCase();
  const hasAmount = amount !== null && amount !== undefined;
  const available = hasAmount && canConvert(original, currency, latestRate);
  const converted = available ? convertBetween(amount, original, currency, latestRate) : null;

  useEffect(() => {
    if (!changed || !available) setConvert(false);
  }, [changed, available]);

  const handle = (next: string) => {
    const target = convertBetween(amount ?? 0, original, next, latestRate);
    const doConvert = convert && hasAmount && target !== null;
    // Untouched amount (undefined) unless a conversion was on and must be applied or undone.
    const undo = convert && !doConvert ? (amount ?? undefined) : undefined;
    onChange({ currency: next, amount: doConvert ? target : undo });
  };
  const toggle = (checked: boolean) => {
    setConvert(checked);
    onChange({ currency, amount: checked && converted !== null ? converted : (amount ?? undefined) });
  };
  const helpId = `${id ?? label}-convert-help`;

  return (
    <div className="flex flex-col gap-2">
      <CurrencySelect id={id} label={label} value={currency} onChange={handle} disabled={disabled} />
      {changed && hasAmount && (
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-center gap-2 text-content">
            <input
              type="checkbox"
              checked={convert}
              disabled={disabled || !available}
              aria-describedby={helpId}
              onChange={(e) => toggle(e.target.checked)}
            />
            {t("currencyChange.convert")}
          </label>
          <p id={helpId} className="text-content-muted" aria-live="polite">
            {!available
              ? t("currencyChange.noRate")
              : convert && converted !== null
                ? t("currencyChange.preview", {
                    from: formatCurrency(amount, original, i18n?.language || "en"),
                    to: formatCurrency(converted, currency, i18n?.language || "en"),
                  })
                : t("currencyChange.relabel", { currency })}
          </p>
        </div>
      )}
    </div>
  );
}
