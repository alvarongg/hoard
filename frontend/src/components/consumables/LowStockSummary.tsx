import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../lib/consumables";
import { FadeIn } from "../motion";
import type { ConsumableSummary } from "../../types/consumable";

const COUNTER_TONES = {
  neutral: "border-border bg-surface",
  warning: "border-warning-soft-border bg-warning-soft",
  danger: "border-danger-soft-border bg-danger-soft",
} as const;

interface CounterProps {
  label: string;
  value: number;
  alert?: keyof typeof COUNTER_TONES;
  className?: string;
}

/** Counter tile: alert colours only apply while the value is above zero. */
function Counter({ label, value, alert = "neutral", className = "" }: CounterProps) {
  const tone = value > 0 ? alert : "neutral";
  return (
    <div className={`rounded-lg border px-3 py-2 sm:px-4 ${COUNTER_TONES[tone]} ${className}`}>
      <dt className="break-words text-xs text-content-muted">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
    </div>
  );
}

/** Counters plus the list of consumables at or below their minimum. */
export function LowStockSummary({ summary }: { summary: ConsumableSummary }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-label={t("consumables.summaryTitle")} className="grid gap-3 md:grid-cols-[auto_1fr]">
      <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
        <Counter label={t("consumables.totalCount")} value={summary.total} />
        <Counter label={t("consumables.lowCount")} value={summary.lowCount} alert="warning" />
        <Counter label={t("consumables.outCount")} value={summary.outCount} alert="danger" />
        <Counter label={t("consumables.expiringCount")} value={summary.expiringCount} alert="warning" />
        <Counter
          label={t("consumables.expiredCount")}
          value={summary.expiredCount}
          alert="danger"
          className="col-span-2 sm:col-span-1"
        />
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
