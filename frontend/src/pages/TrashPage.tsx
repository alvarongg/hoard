import { useState } from "react";
import { ListSkeleton } from "../components/motion";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Select } from "../components/ui/Select";
import { TrashList } from "../components/trash/TrashList";
import { TrashRetention } from "../components/trash/TrashRetention";
import { useAuth } from "../hooks/useAuth";
import { useTrash } from "../hooks/useTrash";
import type { TrashEntityType } from "../types/trash";

const TYPES: TrashEntityType[] = ["collection_item", "catalog_item", "wishlist_item"];

/** Deleted items: restore them, or delete them for good (admin). */
export function TrashPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [type, setType] = useState<TrashEntityType | "">("");
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const trash = useTrash(type || undefined);
  const entries = trash.data ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-content">{t("trash.title")}</h1>
        {isAdmin && entries.length > 0 && !confirmEmpty && (
          <Button requiresWrite variant="danger" onClick={() => setConfirmEmpty(true)}>
            {t("trash.empty")}
          </Button>
        )}
        {isAdmin && confirmEmpty && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-danger-fg">{t("trash.emptyConfirm")}</span>
            <Button requiresWrite
              variant="danger"
              onClick={() => trash.empty.mutate(undefined, { onSuccess: () => setConfirmEmpty(false) })}
            >
              {t("trash.emptyYes")}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmEmpty(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        )}
      </div>
      <p className="mt-1 text-sm text-content-muted">{t("trash.description")}</p>

      <div className="mt-4 max-w-xs">
        <Select
          label={t("trash.filterType")}
          value={type}
          onChange={(e) => setType(e.target.value as TrashEntityType | "")}
          placeholder={t("trash.allTypes")}
          options={TYPES.map((v) => ({ value: v, label: t(`trash.types.${v}`) }))}
        />
      </div>

      <section aria-label={t("trash.title")} className="mt-4">
        {trash.isLoading && <ListSkeleton />}
        {trash.isError && <ErrorMessage message={t("errors.loadFailed")} onRetry={() => trash.refetch()} />}
        {trash.restore.isError && <ErrorMessage message={trash.restore.error.message} />}
        {!trash.isLoading && !trash.isError && (
          <TrashList
            entries={entries}
            isAdmin={isAdmin}
            onRestore={(e) => trash.restore.mutate(e)}
            onPurge={(e) => trash.purge.mutate(e)}
          />
        )}
      </section>

      {isAdmin && <TrashRetention />}
    </div>
  );
}
