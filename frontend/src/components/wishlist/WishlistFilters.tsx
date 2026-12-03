import { useTranslation } from "react-i18next";
import type { Urgency } from "../../types/wishlist";
import { SelectControl } from "../ui/Select";

interface WishlistFiltersProps {
  priority: number | undefined;
  urgency: Urgency | undefined;
  isActive: boolean | undefined;
  includeAcquired: boolean;
  collectionId?: string;
  collections?: { id: string; name: string }[];
  onCollectionChange?: (collectionId: string | undefined) => void;
  onPriorityChange: (priority: number | undefined) => void;
  onUrgencyChange: (urgency: Urgency | undefined) => void;
  onIsActiveChange: (isActive: boolean | undefined) => void;
  onIncludeAcquiredChange: (includeAcquired: boolean) => void;
  onClear: () => void;
}

/**
 * WishlistFilters - Filter component for wishlist items.
 *
 * Features:
 * - Filter by priority and urgency
 * - Toggle active items
 * - Toggle acquired items
 */
export function WishlistFilters({
  priority,
  urgency,
  isActive,
  includeAcquired,
  collectionId,
  collections = [],
  onCollectionChange,
  onPriorityChange,
  onUrgencyChange,
  onIsActiveChange,
  onIncludeAcquiredChange,
  onClear,
}: WishlistFiltersProps) {
  const { t } = useTranslation();

  const hasFilters = priority !== undefined || urgency !== undefined || isActive !== undefined || includeAcquired || collectionId !== undefined;

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="grid grid-cols-1 gap-4 sm:flex sm:flex-wrap sm:items-end">
        {onCollectionChange && (
          <div>
            <label htmlFor="filter-collection" className="block text-sm font-medium text-content">
              {t("wishlist.filters.collection")}
            </label>
            <SelectControl
              id="filter-collection"
              value={collectionId ?? ""}
              onChange={(e) => onCollectionChange(e.target.value || undefined)}
              className="mt-1 block min-h-11 w-full rounded-md border border-border-strong px-3 py-2 text-base text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            >
              <option value="">{t("common.all")}</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectControl>
          </div>
        )}

        <div>
          <label htmlFor="filter-priority" className="block text-sm font-medium text-content">
            {t("wishlist.filters.priority")}
          </label>
          <SelectControl
            id="filter-priority"
            value={priority ?? ""}
            onChange={(e) => {
              const value = e.target.value;
              onPriorityChange(value ? parseInt(value, 10) : undefined);
            }}
            className="mt-1 block min-h-11 w-full rounded-md border border-border-strong px-3 py-2 text-base text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="">{t("common.all")}</option>
            <option value="1">{t("wishlist.priority.critical")}</option>
            <option value="2">{t("wishlist.priority.high")}</option>
            <option value="3">{t("wishlist.priority.medium")}</option>
            <option value="4">{t("wishlist.priority.low")}</option>
            <option value="5">{t("wishlist.priority.lowest")}</option>
          </SelectControl>
        </div>

        <div>
          <label htmlFor="filter-urgency" className="block text-sm font-medium text-content">
            {t("wishlist.filters.urgency")}
          </label>
          <SelectControl
            id="filter-urgency"
            value={urgency ?? ""}
            onChange={(e) => {
              const value = e.target.value as Urgency | "";
              onUrgencyChange(value || undefined);
            }}
            className="mt-1 block min-h-11 w-full rounded-md border border-border-strong px-3 py-2 text-base text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="">{t("common.all")}</option>
            <option value="critical">{t("wishlist.urgency.critical")}</option>
            <option value="high">{t("wishlist.urgency.high")}</option>
            <option value="medium">{t("wishlist.urgency.medium")}</option>
            <option value="low">{t("wishlist.urgency.low")}</option>
          </SelectControl>
        </div>

        <div>
          <label htmlFor="filter-active" className="block text-sm font-medium text-content">
            {t("wishlist.filters.status")}
          </label>
          <SelectControl
            id="filter-active"
            value={isActive === undefined ? "" : isActive ? "true" : "false"}
            onChange={(e) => {
              const value = e.target.value;
              onIsActiveChange(value === "" ? undefined : value === "true");
            }}
            className="mt-1 block min-h-11 w-full rounded-md border border-border-strong px-3 py-2 text-base text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="">{t("common.all")}</option>
            <option value="true">{t("wishlist.filters.activeOnly")}</option>
            <option value="false">{t("wishlist.filters.inactiveOnly")}</option>
          </SelectControl>
        </div>

        <div className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            id="filter-acquired"
            checked={includeAcquired}
            onChange={(e) => onIncludeAcquiredChange(e.target.checked)}
            className="h-6 w-6 rounded border-border-strong text-accent-fg sm:h-4 sm:w-4 focus:ring-accent"
          />
          <label htmlFor="filter-acquired" className="text-sm font-medium text-content">
            {t("wishlist.filters.includeAcquired")}
          </label>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={onClear}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-4 py-2 text-base font-medium sm:text-sm text-content hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {t("common.clearFilters")}
          </button>
        )}
      </div>
    </div>
  );
}
