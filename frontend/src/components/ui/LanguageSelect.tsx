import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { languageOptions } from "../../lib/languages";
import { IsoSelect, type IsoSelectProps } from "./IsoSelect";

/** ISO 639-1 language dropdown; the stored value is the 2-letter code. */
export function LanguageSelect({ value, ...rest }: IsoSelectProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n?.language || "en";
  const groups = useMemo(
    () => [
      {
        options: languageOptions(locale, value).map((o) => ({
          value: o.code,
          label: `${o.label} (${o.code})`,
        })),
      },
    ],
    [locale, value],
  );
  return (
    <IsoSelect {...rest} value={value} groups={groups} emptyLabel={t("ui.select.none")} />
  );
}
