import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { useCollection } from "../hooks/useCollection";
import { useShelf } from "../hooks/useShelf";
import { VirtualShelf } from "../components/shelf/VirtualShelf";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { EmptyState } from "../components/ui/EmptyState";
import { DEFAULT_TILE_WIDTH, MAX_TILE_WIDTH, MIN_TILE_WIDTH } from "../lib/shelfLayout";
import type { ShelfEntry, ShelfGroupBy, ShelfSort } from "../types/shelf";
import { SelectControl } from "../components/ui/Select";

const GROUPS: ShelfGroupBy[] = ["none", "location", "platform", "kind", "condition"];
const SORTS: ShelfSort[] = ["title", "year", "acquired", "recent"];

/** Virtual shelf: covers or spines of every copy, grouped and zoomable. */
export function CollectionShelfPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const collection = useCollection(id ?? "");
  const [groupBy, setGroupBy] = useState<ShelfGroupBy>("location");
  const [sort, setSort] = useState<ShelfSort>("title");
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"covers" | "spines">("covers");
  const [tileWidth, setTileWidth] = useState(DEFAULT_TILE_WIDTH);
  const shelf = useShelf(id, { groupBy, sort, q });

  const entries = useMemo<ShelfEntry[]>(
    () => shelf.data?.pages.flatMap((p) => p.items) ?? [],
    [shelf.data],
  );
  const groupCounts = useMemo(
    () => Object.fromEntries((shelf.data?.pages[0]?.groups ?? []).map((g) => [g.label, g.count])),
    [shelf.data],
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = shelf;
  const needMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const total = shelf.data?.pages[0]?.total ?? 0;

  return (
    <main>
      <Link to={`/collections/${id}`} className="text-sm text-accent-fg underline">
        ← {collection.data?.name ?? t("navigation.collections")}
      </Link>
      <h1 className="mt-1 text-2xl font-bold text-content">{t("shelf.title")}</h1>

      <form
        aria-label={t("shelf.controls")}
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_12rem_10rem_12rem]"
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="flex flex-col gap-1 text-sm">
          {t("common.search")}
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="rounded border border-border bg-surface px-2 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("shelf.groupBy")}
          <SelectControl
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as ShelfGroupBy)}
            className="rounded border border-border bg-surface px-2 py-1.5"
          >
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {t(`shelf.group.${g}`)}
              </option>
            ))}
          </SelectControl>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("catalogUx.sort.label")}
          <SelectControl
            value={sort}
            onChange={(e) => setSort(e.target.value as ShelfSort)}
            className="rounded border border-border bg-surface px-2 py-1.5"
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`shelf.sort.${s}`)}
              </option>
            ))}
          </SelectControl>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("shelf.view")}
          <SelectControl
            value={mode}
            onChange={(e) => setMode(e.target.value as "covers" | "spines")}
            className="rounded border border-border bg-surface px-2 py-1.5"
          >
            <option value="covers">{t("shelf.covers")}</option>
            <option value="spines">{t("shelf.spines")}</option>
          </SelectControl>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("shelf.zoom")}
          <input
            type="range"
            min={MIN_TILE_WIDTH}
            max={MAX_TILE_WIDTH}
            step={8}
            value={tileWidth}
            disabled={mode === "spines"}
            onChange={(e) => setTileWidth(Number(e.target.value))}
          />
        </label>
      </form>

      {shelf.isLoading && <LoadingSpinner />}
      {shelf.error && (
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => shelf.refetch()} />
      )}
      {shelf.data && (
        <>
          <p role="status" className="my-3 text-sm text-content-muted">
            {t("shelf.count", { count: total })}
          </p>
          {total === 0 ? (
            <EmptyState title={t("shelf.empty")} />
          ) : (
            <VirtualShelf
              entries={entries}
              collectionId={id ?? ""}
              grouped={groupBy !== "none"}
              mode={mode}
              tileWidth={tileWidth}
              hasMore={Boolean(hasNextPage)}
              onNeedMore={needMore}
              groupCounts={groupCounts}
            />
          )}
        </>
      )}
    </main>
  );
}
