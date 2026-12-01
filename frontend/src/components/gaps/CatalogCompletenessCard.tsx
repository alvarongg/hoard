import { useTranslation } from "react-i18next";
import { formatCurrency } from "../../lib/money";
import type { GapsCatalog } from "../../types/gaps";

interface CatalogCompletenessCardProps {
  catalog: GapsCatalog;
  selected: boolean;
  onSelect: (catalogId: string) => void;
}

/** One catalog/set of the collection: progress bar, missing count and cost to complete. */
export function CatalogCompletenessCard({
  catalog,
  selected,
  onSelect,
}: CatalogCompletenessCardProps) {
  const { t } = useTranslation();
  const percent = Math.round(catalog.percent);
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(catalog.catalogId)}
        className={`flex w-full flex-col gap-2 rounded-lg border p-3 text-left shadow-sm transition-colors motion-reduce:transition-none ${
          selected ? "border-accent bg-accent/10" : "border-border bg-surface hover:border-accent"
        }`}
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold text-content">{catalog.name}</span>
          <span className="text-sm font-semibold text-content">{percent}%</span>
        </span>
        <span
          role="progressbar"
          aria-label={t("gaps.completeness", { name: catalog.name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
        >
          <span
            className="block h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </span>
        <span className="flex flex-wrap gap-x-4 text-xs text-content-muted">
          <span>{t("gaps.ownedOfTotal", { owned: catalog.owned, total: catalog.total })}</span>
          <span>{t("gaps.missingCount", { count: catalog.missing })}</span>
          <span>
            {t("gaps.costToComplete", { cost: formatCurrency(catalog.estimatedCostUsd, "USD") })}
          </span>
          {catalog.wishlisted > 0 && (
            <span>{t("gaps.wishlisted", { count: catalog.wishlisted })}</span>
          )}
        </span>
      </button>
    </li>
  );
}
