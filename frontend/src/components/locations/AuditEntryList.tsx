import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import type { AuditEntry, AuditEntryStatus } from "../../types/location";

const STATUS_ORDER: AuditEntryStatus[] = ["pending", "missing", "surplus", "found"];

interface AuditEntryListProps {
  entries: AuditEntry[];
  isOpen: boolean;
  onMark: (itemId: string, status: "found" | "missing" | "pending") => void;
}

export function AuditEntryList({ entries, isOpen, onMark }: AuditEntryListProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      {STATUS_ORDER.map((status) => {
        const rows = entries.filter((e) => e.status === status);
        if (rows.length === 0) return null;
        return (
          <section key={status} aria-labelledby={`audit-${status}`}>
            <h3 id={`audit-${status}`} className="mb-1 font-semibold">
              {t(`audit.status.${status}`)} ({rows.length})
            </h3>
            <ul className="flex flex-col divide-y divide-border rounded border border-border">
              {rows.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>
                    {entry.title}
                    {status === "surplus" && (
                      <span className="ml-2 text-content-muted">
                        {t("audit.cameFrom", { path: entry.previousLocationPath ?? t("locations.noLocation") })}
                      </span>
                    )}
                  </span>
                  {isOpen && status !== "surplus" && (
                    <span className="flex gap-2">
                      {status !== "found" && (
                        <Button variant="secondary" onClick={() => onMark(entry.itemId, "found")}
                          aria-label={t("audit.markFoundLabel", { title: entry.title })}>
                          {t("audit.markFound")}
                        </Button>
                      )}
                      {status !== "missing" && (
                        <Button variant="secondary" onClick={() => onMark(entry.itemId, "missing")}
                          aria-label={t("audit.markMissingLabel", { title: entry.title })}>
                          {t("audit.markMissing")}
                        </Button>
                      )}
                      {status !== "pending" && (
                        <Button variant="secondary" onClick={() => onMark(entry.itemId, "pending")}
                          aria-label={t("audit.undoLabel", { title: entry.title })}>
                          {t("audit.undo")}
                        </Button>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
