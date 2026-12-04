import { useDeferredValue, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useConsumableCategoryStats,
  useConsumables,
  useConsumableSummary,
} from "../../hooks/useConsumables";
import { CardGridSkeleton } from "../motion";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { ErrorMessage } from "../ui/ErrorMessage";
import { Modal } from "../ui/Modal";
import { MutationError } from "../ui/MutationError";
import type { Consumable, MovementInput } from "../../types/consumable";
import { ConsumableForm, type ConsumableFormValues } from "./ConsumableForm";
import { ConsumableList, type ConsumableView } from "./ConsumableList";
import { ConsumablesToolbar, type ConsumableFilterState } from "./ConsumablesToolbar";
import { LowStockSummary } from "./LowStockSummary";
import { MovementForm } from "./MovementForm";
import { MovementHistory } from "./MovementHistory";

type Dialog =
  | { kind: "form"; consumable: Consumable | null }
  | { kind: "move"; consumable: Consumable }
  | { kind: "history"; consumable: Consumable }
  | { kind: "delete"; consumable: Consumable };

const NO_FILTERS: ConsumableFilterState = {
  search: "",
  category: "",
  lowOnly: false,
  expiry: "",
  sort: "name",
};

/** Consumables stock: summary, filters, card/list views and the stock dialogs. */
export function ConsumablesTab() {
  const { t } = useTranslation();
  // Calendar expiry events link here with ?consumable=<name>.
  const [filters, setFilters] = useState<ConsumableFilterState>(() => ({
    ...NO_FILTERS,
    search: new URLSearchParams(window.location.search).get("consumable") ?? "",
  }));
  const [view, setView] = useState<ConsumableView>("cards");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [moveError, setMoveError] = useState<string>();
  const [photoError, setPhotoError] = useState<string>();
  const search = useDeferredValue(filters.search);
  const list = useConsumables({
    search,
    category: filters.category,
    lowOnly: filters.lowOnly,
    expiry: filters.expiry,
    sort: filters.sort,
  });
  const summary = useConsumableSummary();
  const categoryStats = useConsumableCategoryStats();
  const items = list.data ?? [];
  const close = () => {
    setDialog(null);
    setMoveError(undefined);
    list.create.reset();
    list.update.reset();
    list.setPhoto.reset();
    list.remove.reset();
  };

  const saveForm = (current: Consumable | null, values: ConsumableFormValues) => {
    const { photo, quantity, ...input } = values;
    const done = (saved: Consumable) => {
      if (photo === undefined) return close();
      // The consumable is already saved: close, and report the photo failure on the page.
      list.setPhoto.mutate(
        { id: saved.id, file: photo },
        {
          onSuccess: close,
          onError: (e) => {
            close();
            setPhotoError(e.message);
          },
        },
      );
    };
    setPhotoError(undefined);
    if (current) list.update.mutate({ id: current.id, data: input }, { onSuccess: done });
    else list.create.mutate({ ...input, quantity }, { onSuccess: done });
  };

  const saveMovement = (consumable: Consumable, data: MovementInput) =>
    list.addMovement.mutate(
      { id: consumable.id, data },
      { onSuccess: close, onError: (e) => setMoveError(e.message) },
    );

  return (
    <div className="flex flex-col gap-4">
      {summary.data && <LowStockSummary summary={summary.data} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <ConsumablesToolbar
            filters={filters}
            categories={categoryStats.data?.categories ?? []}
            counts={categoryStats.data?.counts}
            view={view}
            onFilters={setFilters}
            onView={setView}
          />
        </div>
        <Button requiresWrite onClick={() => setDialog({ kind: "form", consumable: null })}>{t("consumables.add")}</Button>
      </div>

      {photoError !== undefined && (
        <p role="alert" className="text-sm text-danger-fg">
          {t("consumables.errors.photoFailed", { message: photoError })}
        </p>
      )}
      {list.isLoading && <CardGridSkeleton />}
      {list.error && <ErrorMessage message={t("errors.loadFailed")} onRetry={() => list.refetch()} />}
      {!list.isLoading && !list.error && items.length === 0 && <EmptyState title={t("consumables.empty")} description={t("consumables.emptyHint")} />}
      {items.length > 0 && (
        <ConsumableList
          items={items}
          view={view}
          label={t("consumables.listLabel")}
          onMove={(consumable) => setDialog({ kind: "move", consumable })}
          onHistory={(consumable) => setDialog({ kind: "history", consumable })}
          onEdit={(consumable) => setDialog({ kind: "form", consumable })}
          onDelete={(consumable) => setDialog({ kind: "delete", consumable })}
        />
      )}

      {dialog?.kind === "form" && (
        <Modal isOpen onClose={close} title={dialog.consumable ? t("consumables.edit") : t("consumables.add")}>
          <ConsumableForm
            initialData={dialog.consumable}
            categories={categoryStats.data?.categories ?? []}
            isLoading={list.create.isPending || list.update.isPending || list.setPhoto.isPending}
            onCancel={close}
            onSubmit={(values) => saveForm(dialog.consumable, values)}
          />
          <MutationError error={list.create.error ?? list.update.error ?? list.setPhoto.error} />
        </Modal>
      )}
      {dialog?.kind === "move" && (
        <Modal isOpen onClose={close} title={t("consumables.moveTitle", { name: dialog.consumable.name })}>
          <MovementForm
            consumable={dialog.consumable}
            isLoading={list.addMovement.isPending}
            serverError={moveError}
            onCancel={close}
            onSubmit={(data) => saveMovement(dialog.consumable, data)}
          />
        </Modal>
      )}
      {dialog?.kind === "history" && (
        <Modal isOpen wide onClose={close} title={t("consumables.historyTitle", { name: dialog.consumable.name })}>
          <MovementHistory consumable={dialog.consumable} />
        </Modal>
      )}
      {dialog?.kind === "delete" && (
        <Modal isOpen onClose={close} title={t("consumables.deleteTitle", { name: dialog.consumable.name })}>
          <p className="text-sm text-content">{t("consumables.deleteHint")}</p>
          <MutationError error={list.remove.error} />
          <div className="mt-4 flex gap-2">
            <Button requiresWrite variant="danger" isLoading={list.remove.isPending} onClick={() => list.remove.mutate(dialog.consumable.id, { onSuccess: close })}>
              {t("common.delete")}
            </Button>
            <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
