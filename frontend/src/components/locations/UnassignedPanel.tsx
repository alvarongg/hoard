import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../ui/EmptyState";
import { MutationError } from "../ui/MutationError";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { LocationItemsTable } from "./LocationItemsTable";
import { MoveItemsBar } from "./MoveItemsBar";
import { useLocationMutations, useUnassignedItems } from "../../hooks/useLocations";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { flattenLocations } from "../../lib/locationTree";
import type { LocationNode } from "../../types/location";
import { useNavigate } from "react-router-dom";

export function UnassignedPanel({ tree }: { tree: LocationNode[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const debounced = useDebouncedValue(q, 300);
  const items = useUnassignedItems(debounced, true);
  const { moveItems } = useLocationMutations();
  const rows = items.data ?? [];

  return (
    <section aria-labelledby="unassigned-title" className="flex flex-col gap-4">
      <h2 id="unassigned-title" className="text-xl font-bold">{t("locations.unassigned")}</h2>
      <p className="text-sm text-content-muted">{t("locations.unassignedHint")}</p>
      <label className="flex max-w-md flex-col gap-1 text-sm">
        {t("locations.filterItems")}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className="rounded border border-border bg-surface px-2 py-1" />
      </label>
      <MutationError error={moveItems.error} />
      {items.isLoading ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyState title={t("locations.noUnassigned")} />
      ) : (
        <>
          <MoveItemsBar
            count={selected.size}
            options={flattenLocations(tree)}
            isPending={moveItems.isPending}
            onPrintLabels={() => navigate(`/labels?i=${[...selected].join(",")}`)}
            onMove={(target) => moveItems.mutate({ itemIds: [...selected], locationId: target }, { onSuccess: () => setSelected(new Set()) })}
          />
          <LocationItemsTable
            items={rows}
            selected={selected}
            onToggle={(id) => setSelected((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; })}
            onToggleAll={(c) => setSelected(c ? new Set(rows.map((r) => r.id)) : new Set())}
          />
        </>
      )}
    </section>
  );
}
