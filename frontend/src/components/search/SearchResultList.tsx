/**
 * SearchResultList component for displaying search results.
 *
 * Requirements: 6.7, 6.10
 */

import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import type { CatalogSearchResultItem } from "../../types/search";
import { ItemCover } from "../ui/ItemCover";

interface SearchResultListProps {
  /** Search result items */
  items: CatalogSearchResultItem[];
  /** Callback when an item is selected */
  onSelect?: (item: CatalogSearchResultItem) => void;
  /** Whether results are loading */
  isLoading?: boolean;
  /** Empty state message */
  emptyMessage?: string;
  /** Hint under the empty message; null hides it (e.g. before any search). */
  emptyHint?: string | null;
  /** When set, the empty state offers a "clear filters" button. */
  onClearFilters?: () => void;
}

/** Platform, region and year of a result; never the internal id. */
function meta(item: CatalogSearchResultItem): string {
  return [item.platform ?? item.catalogName, item.region, item.releaseYear]
    .filter((v) => v !== null && v !== undefined && v !== "")
    .join(" · ");
}

/**
 * Accessible list of search results.
 */
export function SearchResultList({
  items,
  onSelect,
  isLoading = false,
  emptyMessage,
  emptyHint,
  onClearFilters,
}: SearchResultListProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-center py-12"
      >
        <svg
          className="h-8 w-8 animate-spin text-content-muted"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
        <span className="ml-2 text-content-muted">{t("common.loading")}</span>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="py-12 text-center text-content-muted"
      >
        <p>{emptyMessage ?? t("search.noResults")}</p>
        {emptyHint !== null && (
          <p className="mt-2 text-sm">{emptyHint ?? t("search.noResultsHint")}</p>
        )}
        {onClearFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-3 min-h-11 rounded-md border border-border-strong px-4 py-2 text-sm font-medium text-content hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {t("search.clearFilters")}
          </button>
        )}
      </div>
    );
  }

  return (
    <ul
      role="listbox"
      aria-label={t("search.resultsLabel")}
      className="divide-y divide-border"
    >
      <RowList count={items.length}>
{items.map((item, index) => (
        <RowItem key={item.id} index={index} count={items.length} role="presentation">
          <button
            type="button"
            role="option"
            onClick={() => onSelect?.(item)}
            className="w-full cursor-pointer border-none bg-transparent px-4 py-3 text-left hover:bg-surface-muted focus:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent"
          >
            <div className="flex items-center justify-between gap-3">
              <ItemCover src={item.coverImageUrl} title={item.title} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-content">
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="mt-1 truncate text-sm text-content-muted">
                    {item.subtitle}
                  </p>
                )}
              </div>
              {meta(item) && (
                <span className="ml-3 shrink-0 text-right text-xs text-content-muted">
                  {meta(item)}
                </span>
              )}
            </div>
          </button>
        </RowItem>
      ))}
</RowList>
    </ul>
  );
}
