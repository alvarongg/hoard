import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { useCatalogs } from "../hooks/useCatalogs";
import { useCatalogItemSearch } from "../hooks/useCatalogSearch";
import { useUrlSearchState } from "../components/catalog/useUrlSearchState";
import { SearchBar } from "../components/catalog/SearchBar";
import { CatalogFilters } from "../components/catalog/CatalogFilters";
import { CatalogResultGrid } from "../components/catalog/CatalogResultGrid";
import { Pagination } from "../components/catalog/Pagination";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { EmptyState } from "../components/ui/EmptyState";
import { PAGE_SIZE, activeFilterCount, emptyState } from "../lib/catalogSearchState";
import { MobileFiltersPanel } from "../components/ui/MobileFiltersPanel";
import { useScrollRestore } from "../lib/scrollRestore";

/** Global catalog search (all catalogs) with facet filters and a photo grid. */
export function CatalogsPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const [state, setState] = useUrlSearchState();
  const search = useCatalogItemSearch(state);
  const catalogs = useCatalogs();
  const ready = search.isSuccess && !search.isPlaceholderData;
  useScrollRestore(`${location.pathname}${location.search}`, ready);

  const kinds = state.multi.kind;
  const visibleCatalogs = (catalogs.data ?? []).filter(
    (c) => kinds.length === 0 || (c.kind != null && kinds.includes(c.kind)),
  );

  return (
    <div>
      <h1 className="text-2xl font-bold text-content">{t("catalogs.title")}</h1>

      <div className="mt-4">
        <SearchBar state={state} placeholder={t("catalogUx.searchAll")} onChange={setState} />
      </div>

      {visibleCatalogs.length > 0 && (
        <details className="mt-4 rounded-lg border border-border p-3" open={visibleCatalogs.length <= 12}>
          <summary className="cursor-pointer text-sm font-semibold">
            {t("catalogUx.catalogList", { count: visibleCatalogs.length })}
          </summary>
          <ul className="mt-3 flex flex-wrap gap-2">
            {visibleCatalogs.map((catalog) => (
              <li key={catalog.id}>
                <Link
                  to={`/catalogs/${catalog.id}`}
                  aria-label={catalog.name}
                  className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm hover:border-accent max-sm:min-h-11"
                >
                  <span>{catalog.name}</span>
                  <span className="text-content-muted">{catalog.totalItems}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[19rem_minmax(0,1fr)]">
        <div role="group" aria-label={t("catalogUx.filters.title")} className="lg:sticky lg:top-4 lg:self-start">
          <MobileFiltersPanel count={activeFilterCount(state)}>
            <CatalogFilters state={state} data={search.data} mode="global" onChange={setState} />
          </MobileFiltersPanel>
        </div>

        <section aria-label={t("catalogUx.results")} aria-busy={search.isFetching}>
          {search.isLoading && <LoadingSpinner />}
          {search.error && (
            <ErrorMessage message={t("errors.loadFailed")} onRetry={() => search.refetch()} />
          )}
          {search.data && (
            <>
              {search.data.fuzzy && search.data.didYouMean && (
                <p role="status" className="mb-2 text-sm text-content">
                  {t("catalogUx.didYouMean", { title: search.data.didYouMean })}
                </p>
              )}
              <p role="status" className="mb-3 text-sm text-content-muted">
                {t("catalogUx.resultsCount", { count: search.data.total })}
              </p>
              {search.data.items.length === 0 ? (
                <EmptyState
                  title={t("common.noResults")}
                  description={t("ui.noResultsHint")}
                  action={
                    <button
                      type="button"
                      className="min-h-11 rounded border border-border px-4 py-2 text-sm hover:bg-surface-muted"
                      onClick={() => setState({ ...emptyState(), q: state.q })}
                    >
                      {t("ui.clearFilters")}
                    </button>
                  }
                />
              ) : (
                <CatalogResultGrid items={search.data.items} />
              )}
              <Pagination
                page={state.page}
                total={search.data.total}
                pageSize={PAGE_SIZE}
                onPage={(page) => setState({ ...state, page })}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
