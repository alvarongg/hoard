import { formatDateTime } from "../../lib/format";
import { useTranslation } from "react-i18next";
import type { AuditEntry } from "../../types/audit";

export function formatAuditValue(value: unknown, empty: string): string {
  if (value === null || value === undefined || value === "") return empty;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

interface AuditEntryRowProps {
  entry: AuditEntry;
  /** Show which item the row is about (admin log). */
  showItem?: boolean;
}

/** One history line: actor, time, action and (for edits) field old -> new. */
export function AuditEntryRow({ entry, showItem = false }: AuditEntryRowProps) {
  const { t, i18n } = useTranslation();
  const when = formatDateTime(entry.createdAt, i18n.language);
  const who = entry.actorName ?? t("history.system");
  const empty = t("history.emptyValue");

  return (
    <li className="rounded-md border border-border px-3 py-2 text-sm">
      <p className="text-content-muted">
        <time dateTime={entry.createdAt}>{when}</time> · {who}
        {showItem && entry.entityLabel ? ` · ${entry.entityLabel}` : ""}
      </p>
      {entry.action === "updated" ? (
        <p>
          <strong>{entry.field}</strong>: {formatAuditValue(entry.oldValue, empty)} →{" "}
          {formatAuditValue(entry.newValue, empty)}
        </p>
      ) : (
        <p>{t(`history.actions.${entry.action}`)}</p>
      )}
    </li>
  );
}
