import { useTranslation } from "react-i18next";
import { Money } from "../ui/Money";
import type { PriceAggregates } from "../../types/wishlist";

interface PriceAggregatesPanelProps {
  aggregates: PriceAggregates;
  currency?: string;
}

/**
 * PriceAggregatesPanel - Panel component for displaying price statistics.
 *
 * Shows average, min, max prices and sighting counts.
 */
export function PriceAggregatesPanel({ aggregates, currency = "USD" }: PriceAggregatesPanelProps) {
  const { t } = useTranslation();

  const formatPrice = (price: number | null) =>
    price === null ? (
      t("wishlist.aggregates.noData")
    ) : (
      <Money amount={price} currency={currency} />
    );

  return (
    <section aria-labelledby="price-aggregates-heading" className="rounded-lg border border-border bg-surface p-4">
      <h3 id="price-aggregates-heading" className="text-lg font-semibold text-content">
        {t("wishlist.aggregates.title")}
      </h3>

      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <dt className="text-sm font-medium text-content-muted">{t("wishlist.aggregates.average")}</dt>
          <dd className="mt-1 text-lg font-semibold text-content">
            {formatPrice(aggregates.avgPrice)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">{t("wishlist.aggregates.minimum")}</dt>
          <dd className={`mt-1 text-lg font-semibold ${aggregates.minPrice === null || aggregates.minPrice === undefined ? "text-content-muted" : "text-success-fg"}`}>
            {formatPrice(aggregates.minPrice)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">{t("wishlist.aggregates.maximum")}</dt>
          <dd className={`mt-1 text-lg font-semibold ${aggregates.maxPrice === null || aggregates.maxPrice === undefined ? "text-content-muted" : "text-danger-fg"}`}>
            {formatPrice(aggregates.maxPrice)}
          </dd>
        </div>

        <div>
          <dt className="text-sm font-medium text-content-muted">{t("wishlist.aggregates.totalSightings")}</dt>
          <dd className="mt-1 text-lg font-semibold text-content">
            {aggregates.totalSightings}
          </dd>
        </div>
      </dl>

      {aggregates.totalSightings > 0 && (
        <p className="mt-3 text-sm text-content-muted">
          {t("wishlist.aggregates.availableCount", { count: aggregates.availableSightings })}
        </p>
      )}
    </section>
  );
}
