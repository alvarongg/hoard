import { ReadOnlyFieldset } from "../components/ui/ReadOnlyFieldset";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Breadcrumb } from "../components/catalog/Breadcrumb";
import { GeneralTab } from "../components/items/page/GeneralTab";
import { HistoryTab } from "../components/items/page/HistoryTab";
import { ItemHeader } from "../components/items/page/ItemHeader";
import { ItemTabs } from "../components/items/page/ItemTabs";
import { PricesTab } from "../components/items/page/PricesTab";
import { LoanPanel } from "../components/loans/LoanPanel";
import { MaintenancePanel } from "../components/maintenance/MaintenancePanel";
import { MutationError } from "../components/ui/MutationError";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { useCollection } from "../hooks/useCollection";
import { useCollectionItem } from "../hooks/useCollectionItems";
import { useCollections } from "../hooks/useCollections";
import { useFieldSchemas } from "../hooks/useFieldSchemas";
import { useItemEditForm } from "../hooks/useItemEditForm";
import { useItemLoans } from "../hooks/useLoans";
import { useMaintenance } from "../hooks/useCollectorWorkflow";
import { useState } from "react";

/** Page of one owned copy: fixed header plus General, Maintenance, Loan, Prices and History tabs. */
export function CollectionItemPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { collectionId = "", itemId = "" } = useParams<{ collectionId: string; itemId: string }>();
  const collection = useCollection(collectionId);
  const all = useCollections();
  const { item, parts, update, updateParts, addToCollection, removeFromCollection, remove } =
    useCollectionItem(itemId);
  const data = item.data;
  const form = useItemEditForm(data, parts.data);
  const fieldSchemas = useFieldSchemas(data?.subCategoryId);
  const loans = useItemLoans(itemId);
  const maintenance = useMaintenance(itemId);
  const [message, setMessage] = useState<string | null>(null);

  if (item.isLoading) {
    return (
      <div>
        <LoadingSpinner />
      </div>
    );
  }
  if (item.error || !data) {
    return (
      <div>
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => item.refetch()} />
      </div>
    );
  }

  const template = (parts.data?.parts ?? []).map((p) => ({
    key: p.key,
    nameEs: p.nameEs,
    nameEn: p.nameEn,
    role: p.role,
    retired: p.retired,
  }));
  const collections = all.data ?? [];
  const heldIds = data.collectionIds ?? [];
  const pendingTasks = (maintenance.data ?? []).filter((s) => !s.isDone).length;
  const activeLoans = (loans.data ?? []).filter((l) => l.status === "active").length;

  const save = () =>
    update.mutate(form.buildPayload(), { onSuccess: () => setMessage(t("itemPage.saved")) });
  const saveParts = () =>
    updateParts.mutate(form.partState, { onSuccess: () => setMessage(t("itemPage.partsSaved")) });

  return (
    <div className="w-full">
      <Breadcrumb
        items={[
          { label: t("navigation.collections"), to: "/collections" },
          { label: collection.data?.name ?? "…", to: `/collections/${collectionId}` },
          { label: data.catalogTitle ?? data.catalogItemId },
        ]}
      />
      <ItemHeader item={data} message={message} />
      <MutationError error={update.error ?? updateParts.error} />
      <ItemTabs
        counts={{ mantenimiento: pendingTasks, prestamo: activeLoans }}
        panels={{
          general: (
            <ReadOnlyFieldset>
            <GeneralTab
              item={data}
              collectionId={collectionId}
              form={form}
              template={template}
              partsLoading={parts.isLoading}
              fieldSchemas={fieldSchemas.data ?? []}
              onSave={save}
              isSaving={update.isPending}
              onSaveParts={saveParts}
              isSavingParts={updateParts.isPending}
            />
            </ReadOnlyFieldset>
          ),
          mantenimiento: (
            <div className="[&>section]:mt-0">
              <MaintenancePanel collectionItemId={itemId} />
            </div>
          ),
          prestamo: (
            <div className="[&>section]:mt-0">
              <LoanPanel collectionItemId={itemId} />
            </div>
          ),
          precios: (
            <ReadOnlyFieldset>
              <PricesTab
                item={data}
                onSave={(payload, done) => update.mutate(payload, { onSuccess: done })}
                isSaving={update.isPending}
              />
            </ReadOnlyFieldset>
          ),
          historial: (
            <ReadOnlyFieldset>
            <HistoryTab
              itemId={itemId}
              holding={collections.filter((c) => heldIds.includes(c.id))}
              others={collections.filter((c) => !heldIds.includes(c.id))}
              onRemoveFromCollection={(id) => removeFromCollection.mutate(id)}
              onAddToCollection={(id, done) => addToCollection.mutate(id, { onSuccess: done })}
              onDelete={() =>
                remove.mutate(undefined, { onSuccess: () => navigate(`/collections/${collectionId}`) })
              }
            />
            </ReadOnlyFieldset>
          ),
        }}
      />
    </div>
  );
}
