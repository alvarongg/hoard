import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  useCollectionCatalogMutations,
  useCollectionCatalogs,
} from "../../hooks/useCollectorWorkflow";
import { useCatalogs } from "../../hooks/useCatalogs";
import { describeApiError } from "../../lib/apiErrors";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { CatalogQuickAdd } from "./CatalogQuickAdd";

interface CollectionCatalogsSectionProps {
  collectionId: string;
}

export function CollectionCatalogsSection({
  collectionId,
}: CollectionCatalogsSectionProps) {
  const { t } = useTranslation();
  const { data: linked = [] } = useCollectionCatalogs(collectionId);
  const { data: allCatalogs = [] } = useCatalogs();
  const { associate, dissociate, quickAdd } =
    useCollectionCatalogMutations(collectionId);
  const [selected, setSelected] = useState("");
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  const failure = associate.error ?? dissociate.error ?? quickAdd.error;

  const linkedIds = new Set(linked.map((c) => c.id));
  // Linking a catalog also adds its sub-category to a single-category collection;
  // the backend rejects only catalogs of another main category (with a clear message).
  const available = allCatalogs.filter((c) => !linkedIds.has(c.id));

  return (
    <Card>
      <h2 className="mb-2 text-lg font-semibold text-content">
        {t("collector.collectionCatalogs.title")}
      </h2>
      {linked.length === 0 ? (
        <p className="text-sm text-content-muted">
          {t("collector.collectionCatalogs.empty")}
        </p>
      ) : (
        <ul className="mb-3 flex flex-col gap-1">
          {linked.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between text-sm"
            >
              <span>{c.name}</span>
              <Button requiresWrite
                type="button"
                variant="secondary"
                onClick={() => dissociate.mutate(c.id)}
              >
                {t("collector.collectionCatalogs.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {failure && (
        <p role="alert" className="mb-2 text-sm text-danger-fg">
          {describeApiError(failure, t, t("errors.saveFailed"))}
        </p>
      )}

      {showQuickAdd ? (
        <CatalogQuickAdd
          isLoading={quickAdd.isPending}
          onCreate={(name, tematica) =>
            quickAdd.mutate(
              { name, tematica },
              { onSuccess: () => setShowQuickAdd(false) },
            )
          }
          onCancel={() => setShowQuickAdd(false)}
        />
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-full sm:basis-0">
            <Select
              label={t("collector.collectionCatalogs.associate")}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              options={[
                { value: "", label: t("collector.collectionCatalogs.choose") },
                ...available.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          <Button requiresWrite
            type="button"
            disabled={!selected}
            onClick={() =>
              associate.mutate(
                { catalogId: selected },
                { onSuccess: () => setSelected("") },
              )
            }
          >
            {t("collector.collectionCatalogs.add")}
          </Button>
          <Button requiresWrite
            type="button"
            variant="secondary"
            onClick={() => setShowQuickAdd(true)}
          >
            {t("collector.collectionCatalogs.new")}
          </Button>
        </div>
      )}
    </Card>
  );
}
