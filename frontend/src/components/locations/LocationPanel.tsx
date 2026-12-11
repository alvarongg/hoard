import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { locationKindLabel } from "../../lib/locationKinds";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { ErrorMessage } from "../ui/ErrorMessage";
import { MutationError } from "../ui/MutationError";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { LocationForm } from "./LocationForm";
import { LocationItemsTable } from "./LocationItemsTable";
import { AssignItemsPanel } from "./AssignItemsPanel";
import { MoveItemsBar } from "./MoveItemsBar";
import { useLocationDetail, useLocationItems, useLocationMutations } from "../../hooks/useLocations";
import { useAuditCreate } from "../../hooks/useInventoryAudit";
import { flattenLocations } from "../../lib/locationTree";
import type { LocationNode } from "../../types/location";

type Mode = "view" | "edit" | "addChild" | "assign";

interface LocationPanelProps {
  locationId: string;
  tree: LocationNode[];
}

export function LocationPanel({ locationId, tree }: LocationPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("view");
  const [deep, setDeep] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const detail = useLocationDetail(locationId);
  const items = useLocationItems(locationId, deep);
  const { create, update, remove, moveItems } = useLocationMutations();
  const startAudit = useAuditCreate();

  if (detail.isLoading) return <LoadingSpinner />;
  if (detail.isError || !detail.data) return <ErrorMessage message={t("common.error")} />;
  const loc = detail.data;
  const rows = items.data ?? [];
  const options = flattenLocations(tree);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const labelsFor = (kind: "l" | "i", ids: string[]) =>
    navigate(`/labels?${kind}=${ids.join(",")}`);

  return (
    <section aria-labelledby="location-title" className="flex flex-col gap-4">
      <nav aria-label={t("locations.breadcrumbs")}>
        <ol className="flex flex-wrap items-center gap-1 text-sm text-content-muted">
          <li><Link to="/locations" className="hover:underline">{t("locations.root")}</Link></li>
          {loc.breadcrumbs.map((b, index) => (
            <li key={b.id} className="flex items-center gap-1">
              <span aria-hidden="true">›</span>
              {index === loc.breadcrumbs.length - 1 ? (
                <span aria-current="page" className="font-medium text-content">{b.name}</span>
              ) : (
                <Link to={`/locations/${b.id}`} className="hover:underline">{b.name}</Link>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="location-title" className="text-xl font-bold">
          {loc.name}
          {loc.kind && <span className="ml-2 text-sm font-normal text-content-muted">({locationKindLabel(t, loc.kind)})</span>}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button requiresWrite variant="secondary" onClick={() => setMode("assign")}>{t("locations.assign.open")}</Button>
          <Button requiresWrite variant="secondary" onClick={() => setMode("addChild")}>{t("locations.addChild")}</Button>
          <Button requiresWrite variant="secondary" onClick={() => setMode("edit")}>{t("common.edit")}</Button>
          <Button variant="secondary" onClick={() => labelsFor("l", [loc.id])}>{t("labels.printLocation")}</Button>
          <Button requiresWrite
            variant="secondary"
            isLoading={startAudit.isPending}
            onClick={() =>
              startAudit.mutate(
                { locationId: loc.id, includeDescendants: deep },
                { onSuccess: (audit) => navigate(`/audits/${audit.id}`) },
              )
            }
          >
            {t("audit.start")}
          </Button>
          <Button requiresWrite
            variant="danger"
            onClick={() => {
              if (window.confirm(t("locations.deleteConfirm", { name: loc.name })))
                remove.mutate(loc.id, { onSuccess: () => navigate(loc.parentId ? `/locations/${loc.parentId}` : "/locations") });
            }}
          >
            {t("common.delete")}
          </Button>
        </div>
      </div>

      {mode === "edit" && (
        <LocationForm
          initialName={loc.name}
          initialKind={loc.kind}
          submitLabel={t("common.save")}
          isPending={update.isPending}
          onCancel={() => setMode("view")}
          onSubmit={(v) => update.mutate({ id: loc.id, data: v }, { onSuccess: () => setMode("view") })}
        />
      )}
      {mode === "addChild" && (
        <LocationForm
          submitLabel={t("locations.create")}
          isPending={create.isPending}
          onCancel={() => setMode("view")}
          onSubmit={(v) =>
            create.mutate({ ...v, parentId: loc.id }, { onSuccess: (n) => { setMode("view"); navigate(`/locations/${n.id}`); } })
          }
        />
      )}
      {mode === "assign" && (
        <AssignItemsPanel locationId={loc.id} locationName={loc.name} onDone={() => setMode("view")} />
      )}
      {(update.isError || create.isError || remove.isError) && (
        <ErrorMessage message={t("common.error")} />
      )}

      <MutationError error={moveItems.error} />
      <h3 className="text-lg font-semibold">{t("locations.whatIsHere")}</h3>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={deep} onChange={(e) => { setDeep(e.target.checked); setSelected(new Set()); }} />
        {t("locations.includeDescendants", { count: loc.totalItemCount })}
      </label>
      {items.isLoading ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyState title={t("locations.emptyHere")} description={t("locations.emptyHereHint")} />
      ) : (
        <>
          <MoveItemsBar
            count={selected.size}
            options={options}
            isPending={moveItems.isPending}
            onPrintLabels={() => labelsFor("i", [...selected])}
            onMove={(target) =>
              moveItems.mutate({ itemIds: [...selected], locationId: target }, { onSuccess: () => setSelected(new Set()) })
            }
          />
          <div>
            <Button requiresWrite
              type="button"
              variant="secondary"
              disabled={selected.size === 0}
              isLoading={moveItems.isPending}
              onClick={() =>
                moveItems.mutate({ itemIds: [...selected], locationId: null }, { onSuccess: () => setSelected(new Set()) })
              }
            >
              {t("locations.removeFromHere")}
            </Button>
          </div>
          <LocationItemsTable
            items={rows}
            selected={selected}
            onToggle={toggle}
            onToggleAll={(checked) => setSelected(checked ? new Set(rows.map((r) => r.id)) : new Set())}
          />
        </>
      )}
    </section>
  );
}
