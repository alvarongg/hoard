import { useTranslation } from "react-i18next";
import { useAudit } from "../../hooks/useAudit";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ErrorMessage } from "../ui/ErrorMessage";
import { AuditEntryRow } from "./AuditEntryRow";

interface ItemHistoryProps {
  itemId: string;
  entityType?: string;
}

/** Who changed what and when, for one item. */
export function ItemHistory({ itemId, entityType = "collection_item" }: ItemHistoryProps) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useAudit({ entityId: itemId, entityType });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return <ErrorMessage message={t("errors.loadFailed")} onRetry={() => refetch()} />;
  if (!data || data.length === 0) {
    return <p className="text-sm text-content-muted">{t("history.empty")}</p>;
  }
  return (
    <ol className="flex flex-col gap-2" aria-label={t("history.title")}>
      {data.map((entry) => (
        <AuditEntryRow key={entry.id} entry={entry} />
      ))}
    </ol>
  );
}
