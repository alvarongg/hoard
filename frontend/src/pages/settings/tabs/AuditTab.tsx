import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AuditEntryRow } from "../../../components/items/AuditEntryRow";
import { ErrorMessage } from "../../../components/ui/ErrorMessage";
import { Input } from "../../../components/ui/Input";
import { LoadingSpinner } from "../../../components/ui/LoadingSpinner";
import { Select } from "../../../components/ui/Select";
import { useAudit } from "../../../hooks/useAudit";

const ENTITY_TYPES = ["collection_item", "catalog_item", "wishlist_item"] as const;

/** Admin log of every change: who, when, which field, old and new value. */
export function AuditTab() {
  const { t } = useTranslation();
  const [entityType, setEntityType] = useState("");
  const [actor, setActor] = useState("");
  const { data, isLoading, isError, refetch } = useAudit({
    entityType: entityType || undefined,
    actor: actor.trim() || undefined,
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-content-muted">{t("history.adminHint")}</p>
      <div className="grid max-w-2xl gap-3 md:grid-cols-2">
        <Select
          label={t("history.filterType")}
          value={entityType}
          placeholder={t("trash.allTypes")}
          onChange={(e) => setEntityType(e.target.value)}
          options={ENTITY_TYPES.map((v) => ({ value: v, label: t(`trash.types.${v}`) }))}
        />
        <Input label={t("history.filterUser")} value={actor} onChange={(e) => setActor(e.target.value)} />
      </div>
      {isLoading && <LoadingSpinner />}
      {isError && <ErrorMessage message={t("errors.loadFailed")} onRetry={() => refetch()} />}
      {data && data.length === 0 && <p className="text-sm text-content-muted">{t("history.empty")}</p>}
      {data && data.length > 0 && (
        <ol className="flex flex-col gap-2" aria-label={t("history.adminTitle")}>
          {data.map((entry) => (
            <AuditEntryRow key={entry.id} entry={entry} showItem />
          ))}
        </ol>
      )}
    </div>
  );
}
