import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFx } from "../../hooks/useFx";
import { currencyGroups } from "../../lib/currencies";
import { IsoSelect, type IsoSelectProps } from "./IsoSelect";

export interface CurrencySelectProps extends IsoSelectProps {
  /** Extra codes shown first under "Common" (after base and display currencies). */
  priority?: readonly string[];
}

/**
 * ISO 4217 currency dropdown ("USD -- US Dollar"). "Common" lists the base
 * currency, ARS/USD and the usual ones; "All" the rest alphabetically. A saved
 * code outside the list stays selectable so existing data is never hidden.
 */
export function CurrencySelect({ priority = [], value, ...rest }: CurrencySelectProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n?.language || "en";
  const { settings } = useFx();
  const priorityKey = priority.join(",");
  const groups = useMemo(() => {
    const { common, others } = currencyGroups(locale, {
      priority: [settings.baseCurrency, ...priorityKey.split(",").filter(Boolean)],
      current: value,
    });
    const toOption = (o: { code: string; label: string }) => ({ value: o.code, label: o.label });
    return [
      { label: t("ui.currencySelect.common"), options: common.map(toOption) },
      { label: t("ui.currencySelect.all"), options: others.map(toOption) },
    ];
  }, [locale, settings.baseCurrency, priorityKey, value, t]);
  return <IsoSelect {...rest} value={value} groups={groups} emptyLabel={rest.emptyLabel ?? t("ui.select.none")} />;
}
