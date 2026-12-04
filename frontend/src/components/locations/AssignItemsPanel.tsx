import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CardGrid, CardItem } from "../motion";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { ErrorMessage } from "../ui/ErrorMessage";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { useAssignableItems, useLocationMutations } from "../../hooks/useLocations";
import { useCollections } from "../../hooks/useCollections";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { SelectControl } from "../ui/Select";

const SEARCH_DEBOUNCE_MS = 300;

interface AssignItemsPanelProps {
  locationId: string;
  locationName: string;
  onDone: () => void;
}

/** Pick collection items (filter by collection/text) and move them here in one batch. */
export function AssignItemsPanel({ locationId, locationName, onDone }: AssignItemsPanelProps) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const debounced = useDebouncedValue(q, SEARCH_DEBOUNCE_MS);
  const collections = useCollections();
  const items = useAssignableItems(
    { q: debounced, collectionId: collectionId || undefined, excludeLocationId: locationId },
    true,
  );
  const { moveItems } = useLocationMutations();
  const rows = items.data ?? [];
  const willMove = rows.filter((r) => selected.has(r.id) && r.locationId).length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const submit = () =>
    moveItems.mutate(
      { itemIds: [...selected], locationId },
      { onSuccess: () => { setSelected(new Set()); onDone(); } },
    );

  return (
    <section aria-labelledby="assign-title" className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <h3 id="assign-title" className="text-lg font-semibold">
        {t("locations.assign.title", { name: locationName })}
      </h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-64 flex-col gap-1 text-sm">
          {t("locations.filterItems")}
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="rounded border border-border bg-surface px-2 py-1"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("locations.assign.collection")}
          <SelectControl
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            className="rounded border border-border bg-surface px-2 py-1"
          >
            <option value="">{t("locations.assign.allCollections")}</option>
            {(collections.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </SelectControl>
        </label>
      </div>
      {items.isLoading && <LoadingSpinner />}
      {items.isError && <ErrorMessage message={t("common.error")} />}
      {!items.isLoading && !items.isError && rows.length === 0 && (
        <EmptyState title={t("locations.assign.none")} />
      )}
      {rows.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <CardGrid count={rows.length}>
          {rows.map((item, index) => (
            <CardItem key={item.id} index={index} count={rows.length}>
              <label className="flex h-24 cursor-pointer gap-2 rounded border border-border p-2 text-sm hover:bg-surface-muted">
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggle(item.id)}
                  aria-label={t("locations.select", { title: item.title })}
                  className="mt-1"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-medium" title={item.title}>{item.title}</span>
                  <span className="truncate text-content-muted">{item.collectionName ?? "—"}</span>
                  {item.locationPath ? (
                    <span className="truncate text-warning-fg" title={item.locationPath}>
                      {t("locations.assign.willMove", { path: item.locationPath })}
                    </span>
                  ) : (
                    <span className="truncate text-content-muted">{t("locations.assign.unassignedBadge")}</span>
                  )}
                </span>
              </label>
            </CardItem>
          ))}
        </CardGrid>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm" aria-live="polite">{t("locations.selectedCount", { count: selected.size })}</span>
        {willMove > 0 && (
          <span role="status" className="text-sm text-warning-fg">
            {t("locations.assign.moveWarning", { count: willMove })}
          </span>
        )}
        <Button requiresWrite type="button" disabled={selected.size === 0} isLoading={moveItems.isPending} onClick={submit}>
          {t("locations.assign.submit", { count: selected.size })}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>{t("common.cancel")}</Button>
      </div>
      {moveItems.isError && <ErrorMessage message={t("common.error")} />}
    </section>
  );
}
