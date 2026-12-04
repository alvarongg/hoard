import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Select } from "../ui/Select";
import { Button } from "../ui/shadcn/button";
import { CURRENCY_OPTIONS } from "./watchEditForm";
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
          <Select
            label={t("priceWatch.currency.selectLabel")}
            value={watch.currencyOverride ?? ""}
            disabled={saving}
            onChange={(e) => void choose(e.target.value)}
            options={[
              { value: "", label: t("priceWatch.currency.automatic") },
              ...CURRENCY_OPTIONS.map((c) => ({ value: c, label: c })),
            ]}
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
