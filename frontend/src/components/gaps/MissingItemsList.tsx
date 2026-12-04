import { useState } from "react";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Plus, Check } from "lucide-react";
import { formatCurrency } from "../../lib/money";
import { useAddMissingToWishlist, useMissingItems, MISSING_PAGE_SIZE } from "../../hooks/useGaps";
import { ItemCover } from "../ui/ItemCover";
import { Button } from "../ui/Button";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";
import { Pagination } from "../catalog/Pagination";
import type { MissingSort } from "../../types/gaps";
import { SelectControl } from "../ui/Select";

const SORTS: MissingSort[] = ["title", "price_asc", "price_desc", "year", "priority"];

interface MissingItemsListProps {
  collectionId: string;
  catalogId: string;
}

/** Missing items of one catalog, with price, priority and an "add to wishlist" button. */
export function MissingItemsList({ collectionId, catalogId }: MissingItemsListProps) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<MissingSort>("title");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const missing = useMissingItems(collectionId, catalogId, { sort, q, page });
  const add = useAddMissingToWishlist(collectionId);

  return (
    <section aria-label={t("gaps.missingTitle")} aria-busy={missing.isFetching}>
      <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_14rem]">
        <label className="flex flex-col gap-1 text-sm">
          {t("common.search")}
          <input
            type="search"
            className="rounded border border-border bg-surface px-2 py-1.5"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("catalogUx.sort.label")}
          <SelectControl
            className="rounded border border-border bg-surface px-2 py-1.5"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as MissingSort);
              setPage(1);
            }}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`gaps.sort.${s}`)}
              </option>
            ))}
          </SelectControl>
        </label>
      </div>

      {missing.isLoading && <LoadingSpinner />}
      {missing.error && (
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => missing.refetch()} />
      )}
      {missing.data && (
        <>
          <p role="status" className="mb-3 text-sm text-content-muted">
            {t("gaps.missingSummary", {
              count: missing.data.total,
              cost: formatCurrency(missing.data.estimatedCostUsd, "USD"),
            })}
          </p>
          {missing.data.items.length === 0 ? (
            <EmptyState title={t("gaps.nothingMissing")} />
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              <RowList count={missing.data.items.length}>
{missing.data.items.map((item, index) => (
                <RowItem
                  key={item.id}
                  index={index}
                  count={missing.data.items.length}
                  className="flex h-full min-w-0 gap-3 rounded-lg border border-border bg-surface p-3"
                >
                  <ItemCover
                    src={item.coverUrl}
                    fallbackSrc={item.coverFallbackUrl}
                    title={item.title}
                    size="md"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      to={`/catalogs/${catalogId}/items/${item.id}`}
                      className="truncate font-semibold text-accent-fg underline"
                    >
                      {item.title}
                    </Link>
                    <span className="truncate text-xs text-content-muted">
                      {[item.region, item.releaseYear].filter(Boolean).join(" · ")}
                    </span>
                    <span className="text-sm">
                      {item.priceUsd === null
                        ? t("gaps.noPrice")
                        : formatCurrency(item.priceUsd, "USD")}
                    </span>
                    {item.inWishlist ? (
                      <span className="inline-flex items-center gap-1 text-sm text-content-muted">
                        <Check className="h-4 w-4" aria-hidden="true" />
                        {t("gaps.inWishlist", { priority: item.priority ?? 3 })}
                      </span>
                    ) : (
                      <Button requiresWrite
                        type="button"
                        disabled={add.isPending}
                        aria-label={t("gaps.addToWishlistLabel", { title: item.title })}
                        onClick={() => add.mutate(item.id)}
                      >
                        <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
                        {t("gaps.addToWishlist")}
                      </Button>
                    )}
                  </div>
                </RowItem>
              ))}
</RowList>
            </ul>
          )}
          <Pagination
            page={page}
            pageSize={MISSING_PAGE_SIZE}
            total={missing.data.total}
            onPage={setPage}
          />
        </>
      )}
    </section>
  );
}
