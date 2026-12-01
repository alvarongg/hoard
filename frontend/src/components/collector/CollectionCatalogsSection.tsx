import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  useCollectionCatalogMutations,
  useCollectionCatalogs,
} from "../../hooks/useCollectorWorkflow";
import { useCatalogs } from "../../hooks/useCatalogs";
import { useCollection } from "../../hooks/useCollection";
import { describeApiError } from "../../lib/apiErrors";
import type { Collection } from "../../types/collection";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { CatalogQuickAdd } from "./CatalogQuickAdd";

interface CollectionCatalogsSectionProps {
  collectionId: string;
}

/** Sub-categories a single-category collection accepts; ``null`` = no restriction. */
function allowedSubCategories(collection: Collection | undefined): Set<string> | null {
  if (collection?.collectionType !== "single_category") return null;
  const ids = collection.subCategoryIds?.length
    ? collection.subCategoryIds
    : [collection.restrictedToSubCategoryId].filter((id): id is string => Boolean(id));
  return ids.length > 0 ? new Set(ids) : null;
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

  const { data: collection } = useCollection(collectionId);
  const allowed = allowedSubCategories(collection);
  const failure = associate.error ?? dissociate.error ?? quickAdd.error;

  const linkedIds = new Set(linked.map((c) => c.id));
  // A single-category collection only accepts items of its sub-categories, so
  // only offer catalogs it can actually use.
  const available = allCatalogs.filter(
    (c) => !linkedIds.has(c.id) && (allowed === null || allowed.has(c.subCategoryId)),
  );

  return (
    <Card>
      <h2 className="mb-2 text-lg font-semibold text-gray-900">
        {t("collector.collectionCatalogs.title")}
      </h2>
      {linked.length === 0 ? (
        <p className="text-sm text-gray-500">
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
              <Button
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
        <p role="alert" className="mb-2 text-sm text-red-600">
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
        <div className="flex items-end gap-2">
          <div className="flex-1">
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
          <Button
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
          <Button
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
