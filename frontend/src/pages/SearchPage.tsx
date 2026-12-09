/**
 * SearchPage component for catalog search.
 *
 * Requirements: 6.7, 6.8, 6.10
 */

import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { MobileFiltersPanel } from "../components/ui/MobileFiltersPanel";
import { filtersFromParams, filtersToParams, countActiveFilters } from "../lib/searchUrlState";
import { LiveRegion } from "../components/ui/LiveRegion";
import { ListSkeleton } from "../components/motion";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { SearchBar } from "../components/search/SearchBar";
import { SearchFilters } from "../components/search/SearchFilters";
import { SearchResultList } from "../components/search/SearchResultList";
import { SearchModeNotice } from "../components/search/SearchModeNotice";
import { useSearchState } from "../hooks/useSearch";
import type { CatalogSearchResultItem } from "../types/search";

const PAGE_SIZE = 20;

export function SearchPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const initialFilters = useMemo(() => filtersFromParams(params), []); // eslint-disable-line react-hooks/exhaustive-deps
  const {
    filters,
    updateFilters,
    clearFilters,
    page,
    setPage,
    data,
    isLoading,
    isError,
    refetch,
  } = useSearchState(initialFilters, PAGE_SIZE);

  // Keep the URL in sync with the filters (replace: no history spam while typing).
  const serialized = filtersToParams(filters).toString();
  useEffect(() => {
    if (serialized !== params.toString()) setParams(new URLSearchParams(serialized), { replace: true });
  }, [serialized]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasTerm = Boolean(filters.q?.trim());
  const activeCount = countActiveFilters(filters);
  const hasCriteria = hasTerm || activeCount > 0;

  // Handle search query change
  const handleQueryChange = (q: string) => {
    updateFilters({ q });
  };

  // Handle item selection
  const handleItemSelect = (item: CatalogSearchResultItem) => {
    // Navigate to catalog item detail
    window.location.href = `/catalogs/${item.catalogId}/items/${item.id}`;
  };

  const resultCount = data?.total ?? 0;
  const searchMode = data?.searchMode ?? "degraded";

  // Derive the screen-reader announcement from current state (no effect needed):
  // once results settle, announce the count or the empty-state message.
  const announcement =
    !isLoading && data && hasCriteria
      ? data.total === 0
        ? t("search.noResults")
        : t("search.resultCount", { count: data.total })
      : null;

  const handleClearFilters = () => {
    clearFilters();
  };
  // Empty-state action: drop the filters but keep what the user typed.
  const handleClearOnlyFilters = () => {
    clearFilters();
    if (filters.q) updateFilters({ q: filters.q });
  };

  if (isError) {
    return (
      <div>
        <ErrorMessage
          message={t("errors.searchFailed")}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-content">
        {t("search.title")}
      </h1>

      {/* Search bar */}
      <div className="mt-4">
        <SearchBar
          value={filters.q ?? ""}
          onChange={handleQueryChange}
          resultCount={resultCount}
          isLoading={isLoading}
        />
      </div>

      {/* Search mode notice */}
      {Boolean(filters.q?.trim()) && data && searchMode === "degraded" && (
        <div className="mt-4">
          <SearchModeNotice mode={searchMode} />
        </div>
      )}

      {/* Filters */}
      <MobileFiltersPanel count={activeCount} className="mt-6">
        <SearchFilters
          filters={filters}
          onFiltersChange={updateFilters}
        />
        <button
          type="button"
          onClick={handleClearFilters}
          className="mt-2 text-sm font-medium text-accent-fg hover:text-accent-soft-fg focus:outline-none focus:ring-2 focus:ring-accent rounded"
        >
          {t("search.clearFilters")}
        </button>
      </MobileFiltersPanel>

      {/* Results */}
      <section aria-labelledby="results-heading" className="mt-6">
        <h2 id="results-heading" className="sr-only">
          {t("search.results")}
        </h2>

        {isLoading ? (
          <ListSkeleton rows={6} />
        ) : (
          <>
            <SearchResultList
              items={data?.items ?? []}
              onSelect={handleItemSelect}
              emptyMessage={hasCriteria ? t("search.noResults") : t("r26b.search.start")}
              emptyHint={hasCriteria ? t("search.noResultsHint") : null}
              onClearFilters={activeCount > 0 ? handleClearOnlyFilters : undefined}
            />

            {/* Pagination */}
            {resultCount > PAGE_SIZE && (
              <nav
                aria-label={t("search.pagination")}
                className="mt-6 flex items-center justify-between"
              >
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-md border border-border-strong px-4 py-2 text-sm font-medium text-content hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t("common.previous")}
                </button>

                <span className="text-sm text-content">
                  {t("search.pageStatus", {
                    current: page + 1,
                    total: Math.ceil(resultCount / PAGE_SIZE),
                  })}
                </span>

                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={(page + 1) * PAGE_SIZE >= resultCount}
                  className="rounded-md border border-border-strong px-4 py-2 text-sm font-medium text-content hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t("common.next")}
                </button>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Live region for announcements */}
      {announcement && <LiveRegion message={announcement} />}
    </div>
  );
}
