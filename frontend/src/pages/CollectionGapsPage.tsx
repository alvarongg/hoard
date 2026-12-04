import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { useCollection } from "../hooks/useCollection";
import { useGapsOverview } from "../hooks/useGaps";
import { CatalogCompletenessCard } from "../components/gaps/CatalogCompletenessCard";
import { MissingItemsList } from "../components/gaps/MissingItemsList";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { EmptyState } from "../components/ui/EmptyState";
import { formatCurrency } from "../lib/money";

/** Gaps dashboard: completeness per catalog, what is missing and what completing costs. */
export function CollectionGapsPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const collection = useCollection(id ?? "");
  const overview = useGapsOverview(id);
  const [chosen, setChosen] = useState<string | null>(null);
  const catalogs = overview.data?.catalogs ?? [];
  const selected = chosen ?? catalogs.find((c) => c.missing > 0)?.catalogId ?? catalogs[0]?.catalogId ?? null;

  return (
    <div>
      <Link to={`/collections/${id}`} className="text-sm text-accent-fg underline">
        ← {collection.data?.name ?? t("navigation.collections")}
      </Link>
      <h1 className="mt-1 text-2xl font-bold text-content">{t("gaps.title")}</h1>

      {overview.isLoading && <LoadingSpinner />}
      {overview.error && (
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => overview.refetch()} />
      )}
      {overview.data && catalogs.length === 0 && (
        <EmptyState title={t("gaps.noCatalogs")} />
      )}
      {overview.data && catalogs.length > 0 && (
        <>
          <p role="status" className="mt-2 text-content">
            {t("gaps.totals", {
              percent: Math.round(overview.data.totals.percent),
              missing: overview.data.totals.missing,
              cost: formatCurrency(overview.data.totals.estimatedCostUsd, "USD"),
            })}
          </p>
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] 2xl:grid-cols-[26rem_minmax(0,1fr)]">
            <ul
              aria-label={t("gaps.catalogs")}
              className="flex flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[80vh] lg:self-start lg:overflow-y-auto"
            >
              {catalogs.map((catalog) => (
                <CatalogCompletenessCard
                  key={catalog.catalogId}
                  catalog={catalog}
                  selected={catalog.catalogId === selected}
                  onSelect={setChosen}
                />
              ))}
            </ul>
            {selected && id && (
              <MissingItemsList key={selected} collectionId={id} catalogId={selected} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
