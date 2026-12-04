import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { AuditEntryList } from "../components/locations/AuditEntryList";
import { AuditScanInput } from "../components/locations/AuditScanInput";
import { useInventoryAudit } from "../hooks/useInventoryAudit";

export function AuditPage() {
  const { t } = useTranslation();
  const { auditId } = useParams<{ auditId: string }>();
  const audit = useInventoryAudit(auditId);
  const [unassignMissing, setUnassignMissing] = useState(false);

  if (audit.isLoading) return <LoadingSpinner />;
  if (audit.isError || !audit.data) return <ErrorMessage message={t("common.error")} />;
  const data = audit.data;
  const isOpen = data.status === "open";
  const s = data.summary;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">{t("audit.title", { path: data.locationPath })}</h1>
        <Link to={`/locations/${data.locationId}`} className="text-sm text-accent-fg hover:underline">
          {t("audit.backToLocation")}
        </Link>
      </div>
      <p role="status" className="rounded bg-surface-muted p-3 text-sm">
        {t("audit.summary", { expected: s.expected, found: s.found, missing: s.missing + s.pending, surplus: s.surplus })}
      </p>
      {isOpen && <AuditScanInput onScan={audit.onScan} />}
      <AuditEntryList
        entries={data.entries}
        isOpen={isOpen}
        onMark={(itemId, status) => audit.mark.mutate({ itemId, status })}
      />
      {(audit.mark.isError || audit.close.isError || audit.apply.isError) && (
        <ErrorMessage message={t("common.error")} />
      )}
      {isOpen && (
        <div><Button requiresWrite isLoading={audit.close.isPending} onClick={() => audit.close.mutate()}>{t("audit.close")}</Button></div>
      )}
      {!isOpen && !data.appliedAt && !audit.apply.isSuccess && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-border p-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={unassignMissing} onChange={(e) => setUnassignMissing(e.target.checked)} />
            {t("audit.unassignMissing")}
          </label>
          <Button requiresWrite isLoading={audit.apply.isPending} onClick={() => audit.apply.mutate(unassignMissing)}>
            {t("audit.apply")}
          </Button>
        </div>
      )}
      {(data.appliedAt || audit.apply.isSuccess) && (
        <p role="status" className="text-sm text-content-muted">
          {audit.apply.data
            ? t("audit.applied", { moved: audit.apply.data.movedSurplus, unassigned: audit.apply.data.unassignedMissing })
            : t("audit.alreadyApplied")}
        </p>
      )}
    </div>
  );
}
