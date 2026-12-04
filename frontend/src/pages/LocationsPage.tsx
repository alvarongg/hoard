import { ReadOnlyFieldset } from "../components/ui/ReadOnlyFieldset";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { LocationForm } from "../components/locations/LocationForm";
import { LocationPanel } from "../components/locations/LocationPanel";
import { LocationTreeNav } from "../components/locations/LocationTreeNav";
import { UnassignedPanel } from "../components/locations/UnassignedPanel";
import { useLocationMutations, useLocationTree } from "../hooks/useLocations";

export const UNASSIGNED_ID = "unassigned";

export function LocationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { locationId } = useParams<{ locationId: string }>();
  const [adding, setAdding] = useState(false);
  const tree = useLocationTree();
  const { create } = useLocationMutations();

  if (tree.isLoading) return <LoadingSpinner />;
  if (tree.isError || !tree.data) return <ErrorMessage message={t("common.error")} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("locations.title")}</h1>
        <div className="flex gap-2">
          <Link to="/audits" className="rounded border border-border px-3 py-2 text-sm hover:bg-surface-muted">
            {t("audit.listTitle")}
          </Link>
          <Button requiresWrite onClick={() => setAdding(true)}>{t("locations.addRoot")}</Button>
        </div>
      </div>
      {adding && (
        <LocationForm
          submitLabel={t("locations.create")}
          isPending={create.isPending}
          onCancel={() => setAdding(false)}
          onSubmit={(v) =>
            create.mutate(v, { onSuccess: (n) => { setAdding(false); navigate(`/locations/${n.id}`); } })
          }
        />
      )}
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="flex flex-col gap-3 rounded border border-border p-3">
          <Link
            to={`/locations/${UNASSIGNED_ID}`}
            className="flex items-center rounded border border-border px-2 py-2 text-sm font-medium hover:bg-surface-muted max-sm:min-h-11"
          >
            {t("locations.viewUnassigned")}
          </Link>
          <h2 className="px-2 text-sm font-semibold uppercase tracking-wide text-content-muted">
            {t("locations.treeTitle")}
          </h2>
          {tree.data.length === 0 ? (
            <p className="text-sm text-content-muted">{t("locations.emptyTree")}</p>
          ) : (
            <LocationTreeNav nodes={tree.data} />
          )}
        </div>
        <div>
          {locationId === UNASSIGNED_ID ? (
            <ReadOnlyFieldset><UnassignedPanel tree={tree.data} /></ReadOnlyFieldset>
          ) : locationId ? (
            <LocationPanel key={locationId} locationId={locationId} tree={tree.data} />
          ) : (
            <EmptyState title={t("locations.pickOne")} description={t("locations.pickOneHint")} />
          )}
        </div>
      </div>
    </div>
  );
}
