import { useTranslation } from "react-i18next";
import { MobileFiltersPanel } from "../components/ui/MobileFiltersPanel";
import { useLocation, useParams } from "react-router-dom";
import { useCatalog } from "../hooks/useCatalog";
import { useCatalogItemSearch } from "../hooks/useCatalogSearch";
import { Breadcrumb } from "../components/catalog/Breadcrumb";
import { CatalogFilters } from "../components/catalog/CatalogFilters";
import { CatalogResultGrid } from "../components/catalog/CatalogResultGrid";
import { Pagination } from "../components/catalog/Pagination";
import { SourcesList } from "../components/catalog/SourcesList";
import type { Catalog } from "../types/catalog";
import type { SourceEntry } from "../types/catalogSearch";
import { SearchBar } from "../components/catalog/SearchBar";
import { useUrlSearchState } from "../components/catalog/useUrlSearchState";
import { PAGE_SIZE, activeFilterCount } from "../lib/catalogSearchState";
import { useScrollRestore } from "../lib/scrollRestore";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { EmptyState } from "../components/ui/EmptyState";

/** Catalog-level sources; falls back to the single legacy source fields. */
function catalogSources(c: Catalog & { sourceName?: string | null; sourceUrl?: string | null }): SourceEntry[] {
  if (c.sources && c.sources.length > 0) return c.sources;
  if (c.sourceName) return [{ name: c.sourceName, url: c.sourceUrl ?? null, kind: "data" }];
  return [];
}

export function CatalogDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const catalog = useCatalog(id ?? "");
  const [state, setState] = useUrlSearchState();
  const search = useCatalogItemSearch(state, id);
  const ready = search.isSuccess && !search.isPlaceholderData;
  useScrollRestore(`${location.pathname}${location.search}`, ready);

  if (catalog.isLoading) {
    return (
      <div>
        <LoadingSpinner />
      </div>
    );
  }

  if (catalog.error) {
    return (
      <div>
        <ErrorMessage
          message={t("errors.loadFailed")}
          onRetry={() => catalog.refetch()}
        />
      </div>
    );
  }

  if (!catalog.data) {
    return (
      <div>
        <ErrorMessage message={t("errors.notFound")} />
      </div>
    );
  }

  return (
    <div>
      <Breadcrumb
        items={[
          { label: t("navigation.catalogs"), to: "/catalogs" },
          { label: catalog.data.name },
        ]}
      />
      <h1 className="mt-1 text-2xl font-bold text-content">
        {catalog.data.name}
      </h1>
      {catalog.data.description && (
        <p className="mt-1 text-content-muted">{catalog.data.description}</p>
      )}
      <div className="mt-3">
        <SourcesList
          title={t("sources.catalogTitle")}
          sources={catalogSources(catalog.data)}
          note={t("sources.attribution")}
          testId="catalog-sources"
          collapsible
        />
      </div>

      <div className="mt-4">
        <SearchBar state={state} placeholder={t("catalogUx.searchInCatalog")} onChange={setState} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[19rem_minmax(0,1fr)]">
        <MobileFiltersPanel count={activeFilterCount(state)} className="lg:sticky lg:top-4 lg:self-start">
          <div role="group" aria-label={t("catalogUx.filters.title")}>
            <CatalogFilters state={state} data={search.data} mode="catalog" onChange={setState} />
          </div>
        </MobileFiltersPanel>

        <section aria-label={t("catalogs.items")} aria-busy={search.isFetching}>
          <h2 className="text-lg font-semibold text-content">
            {t("catalogs.items")}
          </h2>

          <div className="mt-3">
            {search.isLoading && <LoadingSpinner />}

            {search.error && (
              <ErrorMessage
                message={t("errors.loadFailed")}
                onRetry={() => search.refetch()}
              />
            )}

            {search.data && (
              <>
                <p role="status" className="mb-3 text-sm text-content-muted">
                  {t("catalogUx.resultsCount", { count: search.data.total })}
                </p>
                {search.data.items.length === 0 ? (
                  <EmptyState title={t("items.empty")} />
                ) : (
                  <CatalogResultGrid items={search.data.items} showCatalog={false} />
                )}
                <Pagination
                  page={state.page}
                  total={search.data.total}
                  pageSize={PAGE_SIZE}
                  onPage={(page) => setState({ ...state, page })}
                />
              </>
            )}
          </div>
        </section>
      </div>

    </div>
  );
}
