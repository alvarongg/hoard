import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../lib/consumables";
import { FadeIn } from "../motion";
import type { ConsumableSummary } from "../../types/consumable";

/** Counters plus the list of consumables at or below their minimum. */
export function LowStockSummary({ summary }: { summary: ConsumableSummary }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={t("consumables.summaryTitle")} className="grid gap-3 md:grid-cols-[auto_1fr]">
      <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
        <div className="rounded-lg border border-border bg-surface px-3 py-2 sm:px-4">
          <dt className="break-words text-xs text-content-muted">{t("consumables.totalCount")}</dt>
          <dd className="text-xl font-bold">{summary.total}</dd>
        </div>
        <div className="rounded-lg border border-warning-soft-border bg-warning-soft px-3 py-2 sm:px-4">
          <dt className="break-words text-xs text-content">{t("consumables.lowCount")}</dt>
          <dd className="text-xl font-bold">{summary.lowCount}</dd>
        </div>
        <div className="rounded-lg border border-danger-soft-border bg-danger-soft px-3 py-2 sm:px-4">
          <dt className="break-words text-xs text-content">{t("consumables.outCount")}</dt>
          <dd className="text-xl font-bold">{summary.outCount}</dd>
        </div>
        <div className="rounded-lg border border-warning-soft-border bg-warning-soft px-3 py-2 sm:px-4">
          <dt className="break-words text-xs text-content">{t("consumables.expiringCount")}</dt>
          <dd className="text-xl font-bold">{summary.expiringCount}</dd>
        </div>
        <div className="rounded-lg border border-danger-soft-border bg-danger-soft px-3 py-2 sm:px-4">
          <dt className="break-words text-xs text-content">{t("consumables.expiredCount")}</dt>
          <dd className="text-xl font-bold">{summary.expiredCount}</dd>
        </div>
      </dl>
      {summary.low.length > 0 && (
        <FadeIn className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-sm">
          <h2 className="mb-1 font-semibold">{t("consumables.lowListTitle")}</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {summary.low.map((c) => (
              <li key={c.id}>
                {c.name}: {formatQuantity(c.quantity, i18n.language)}/{formatQuantity(c.minStock, i18n.language)} {c.unit}
              </li>
            ))}
          </ul>
        </FadeIn>
      )}
    </section>
  );
}
