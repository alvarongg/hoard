import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { countryCodeFromName, countryOptions } from "../../lib/countries";
import { IsoSelect, type IsoSelectProps } from "./IsoSelect";

/**
 * ISO 3166-1 alpha-2 country dropdown. The stored value is the 2-letter code;
 * names are localized. A legacy free-text value ("Japan") is mapped to its code
 * when unambiguous, otherwise kept as the current option.
 */
export function CountrySelect({ value, ...rest }: IsoSelectProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n?.language || "en";
  const code = countryCodeFromName(value) ?? value;
  const groups = useMemo(
    () => [
      {
        options: countryOptions(locale, code).map((o) => ({
          value: o.code,
          label: `${o.label} (${o.code})`,
        })),
      },
    ],
    [locale, code],
  );
  return (
    <IsoSelect
      {...rest}
      value={code}
      groups={groups}
      emptyLabel={t("ui.select.none")}
    />
  );
}
