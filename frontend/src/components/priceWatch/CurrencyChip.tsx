import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CurrencySelect } from "../ui/CurrencySelect";
import { Button } from "../ui/shadcn/button";
import type { PriceWatch } from "../../types/priceWatch";

interface CurrencyChipProps {
  watch: PriceWatch;
  saving?: boolean;
  /** Fixes ``currencyOverride`` on the watch ("" = automatic). */
  onChange: (currency: string) => Promise<void>;
}

/** Tells which currency the price is in when it was guessed or is missing, with a quick fix. */
export function CurrencyChip({ watch, saving, onChange }: CurrencyChipProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const missing = !watch.lastCurrency && watch.lastPrice != null;
  if (!missing && !watch.currencyAssumed) return null;

  const choose = async (value: string) => {
    await onChange(value);
    setEditing(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-currency-chip>
      <span
        className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-content"
        role="status"
      >
        {missing
          ? t("priceWatch.currency.undefinedChip")
          : t("priceWatch.currency.assumedChip", { currency: watch.lastCurrency })}
      </span>
      {editing ? (
        <>
          <CurrencySelect
            label={t("priceWatch.currency.selectLabel")}
            value={watch.currencyOverride ?? ""}
            disabled={saving}
            includeEmpty
            emptyLabel={t("priceWatch.currency.automatic")}
            onChange={(code) => void choose(code)}
          />
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </Button>
        </>
      ) : (
        <Button requiresWrite size="sm" variant="outline" onClick={() => setEditing(true)}>
          {missing ? t("priceWatch.currency.define") : t("priceWatch.currency.change")}
        </Button>
      )}
    </div>
  );
}
