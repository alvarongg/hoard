/**
 * Collection stats panel component.
 *
 * Displays statistics for a collection including total items, investment,
 * value, ROI, and item counts.
 */

import { Money } from "../ui/Money";
import { useTranslation } from "react-i18next";
import type { CollectionStats } from "../../types/collection";

interface CollectionStatsPanelProps {
  stats: CollectionStats;
}

export function CollectionStatsPanel({ stats }: CollectionStatsPanelProps) {
  const { t } = useTranslation();

  const formatCurrency = (value: number | null) =>
    value === null ? "—" : <Money amount={value} currency="USD" />;

  const formatPercentage = (value: number | null): string => {
    if (value === null) return t("collections.stats.roiUnavailable");
    return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
  };

  return (
    <section
      aria-labelledby="collection-stats-heading"
      className="rounded-lg border border-border bg-surface p-4"
    >
      <h3
        id="collection-stats-heading"
        className="mb-4 text-lg font-semibold text-content"
      >
        {t("collections.stats.title")}
      </h3>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.totalItems")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {stats.totalItems}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.differentCategories")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {stats.differentCategoriesCount}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.totalInvested")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {formatCurrency(stats.totalInvested)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.currentValue")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {formatCurrency(stats.currentValue)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.valueGain")}
          </dt>
          <dd
            className={`mt-1 text-2xl font-semibold ${
              stats.valueGain === null
                ? "text-content"
                : stats.valueGain >= 0
                  ? "text-success-fg"
                  : "text-danger-fg"
            }`}
          >
            {formatCurrency(stats.valueGain)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.roi")}
          </dt>
          <dd
            className={`mt-1 text-2xl font-semibold ${
              stats.roiPercentage === null
                ? "text-content-muted"
                : stats.roiPercentage >= 0
                  ? "text-success-fg"
                  : "text-danger-fg"
            }`}
          >
            {formatPercentage(stats.roiPercentage)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.completeItems")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {stats.completeItems}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">
            {t("collections.stats.gradedItems")}
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-content">
            {stats.gradedItems}
          </dd>
        </div>
      </dl>
    </section>
  );
}
