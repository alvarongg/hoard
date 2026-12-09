import { formatDateTime } from "../../lib/format";
import { useTranslation } from "react-i18next";
import { useWatchConfigHistory } from "../../hooks/usePriceWatches";

/** Every saved configuration of the watch, newest first. */
export function ConfigHistory({ watchId }: { watchId: string }) {
  const { t } = useTranslation();
  const { data } = useWatchConfigHistory(watchId);
  if (!data || data.length === 0) return null;
  return (
    <section aria-label={t("priceWatch.edit.history.title")}>
      <h4 className="text-sm font-semibold">{t("priceWatch.edit.history.title")}</h4>
      <ol className="max-h-40 overflow-auto text-xs text-content-muted">
        {data.map((entry) => (
          <li key={entry.version}>
            {t("priceWatch.edit.history.entry", {
              version: entry.version,
              when: formatDateTime(entry.createdAt),
              fields: (entry.changedFields ?? []).map((f) => t(`priceWatch.edit.fields.${f}`, { defaultValue: f })).join(", "),
            })}
          </li>
        ))}
      </ol>
    </section>
  );
}
