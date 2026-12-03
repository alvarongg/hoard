import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { useAuditList } from "../hooks/useInventoryAudit";

export function AuditsPage() {
  const { t } = useTranslation();
  const audits = useAuditList();

  if (audits.isLoading) return <LoadingSpinner />;
  if (audits.isError || !audits.data) return <ErrorMessage message={t("common.error")} />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("audit.listTitle")}</h1>
      {audits.data.length === 0 ? (
        <EmptyState title={t("audit.none")} description={t("audit.noneHint")} />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded border border-border">
          {audits.data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <Link to={`/audits/${a.id}`} className="font-medium text-accent-fg hover:underline">
                {a.locationPath}
              </Link>
              <span className="text-content-muted">
                {t(`audit.sessionStatus.${a.status}`)} · {t("audit.summaryShort", { found: a.summary.found, missing: a.summary.missing + a.summary.pending, surplus: a.summary.surplus })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
