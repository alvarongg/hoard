import { useState } from "react";
import { CardGrid, CardItem, CardGridSkeleton } from "../motion";
import { useTranslation } from "react-i18next";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { AccessoryCard } from "./AccessoryCard";
import { AccessoryForm } from "./AccessoryForm";
import { LowStockList } from "./LowStockList";
import { useAccessories, useLowStock } from "../../hooks/useAccessories";
import type { Accessory } from "../../types/accessory";

/** Protection stock (cases, sleeves, holders) assigned to items: the pre-existing accessories. */
export function ProtectionTab() {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch, create, update, remove } =
    useAccessories();
  const lowStock = useLowStock();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Accessory | null>(null);

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
          {t("accessories.title")}
        </h2>
        <Button onClick={() => setShowForm(true)}>{t("accessories.add")}</Button>
      </div>

      {lowStock.data && lowStock.data.length > 0 && (
        <div className="mt-4 rounded-lg border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-900 dark:bg-yellow-950">
          <LowStockList entries={lowStock.data} />
        </div>
      )}

      <section aria-label={t("accessories.title")} className="mt-6">
        {isLoading && <CardGridSkeleton />}
        {error && (
          <ErrorMessage
            message={t("errors.loadFailed")}
            onRetry={() => refetch()}
          />
        )}
        {!isLoading && !error && (data?.length ?? 0) === 0 && (
          <EmptyState title={t("accessories.empty")} />
        )}
        {!isLoading && !error && (data?.length ?? 0) > 0 && (
          <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            <CardGrid count={data?.length ?? 0}>
              {data?.map((acc, index) => (
                <CardItem
                  key={acc.id}
                  index={index}
                  count={data.length}
                  lift={false}
                  className="h-full"
                >
                  <AccessoryCard
                    accessory={acc}
                    onEdit={(a) => {
                      setEditing(a);
                      setShowForm(true);
                    }}
                    onDelete={(id) => remove.mutate(id)}
                  />
                </CardItem>
              ))}
            </CardGrid>
          </div>
        )}
      </section>

      <Modal
        isOpen={showForm}
        onClose={closeForm}
        title={editing ? t("accessories.title") : t("accessories.add")}
      >
        <AccessoryForm
          initialData={editing}
          isLoading={create.isPending || update.isPending}
          onCancel={closeForm}
          onSubmit={(payload) => {
            if (editing) {
              update.mutate(
                { id: editing.id, data: payload },
                { onSuccess: closeForm },
              );
            } else {
              create.mutate(payload, { onSuccess: closeForm });
            }
          }}
        />
      </Modal>
    </div>
  );
}
