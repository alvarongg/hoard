import { formatDateTime } from "../../lib/format";
import { useTranslation } from "react-i18next";
import { RowItem, RowList } from "../motion";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import type { TrashEntry } from "../../types/trash";

interface TrashListProps {
  entries: TrashEntry[];
  isAdmin: boolean;
  onRestore: (entry: TrashEntry) => void;
  onPurge: (entry: TrashEntry) => void;
}

/** Table of trashed rows with restore (everyone) and delete-forever (admin). */
export function TrashList({ entries, isAdmin, onRestore, onPurge }: TrashListProps) {
  const { t, i18n } = useTranslation();
  if (entries.length === 0) {
    return <EmptyState title={t("trash.emptyTitle")} description={t("trash.emptyDescription")} />;
  }
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{t("trash.title")}</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="py-2">{t("trash.item")}</th>
          <th scope="col">{t("trash.type")}</th>
          <th scope="col">{t("trash.deletedAt")}</th>
          <th scope="col"><span className="sr-only">{t("trash.actions")}</span></th>
        </tr>
      </thead>
      <tbody>
        <RowList count={entries.length}>
{entries.map((entry, index) => (
          <RowItem as="tr" key={`${entry.entityType}-${entry.entityId}`} index={index} count={entries.length} className="hoard-row border-b border-border">
            <td className="py-2 font-medium">{entry.label}</td>
            <td>{t(`trash.types.${entry.entityType}`)}</td>
            <td>{formatDateTime(entry.deletedAt, i18n.language)}</td>
            <td className="flex justify-end gap-2 py-2">
              <Button requiresWrite
                variant="secondary"
                type="button"
                aria-label={t("trash.restoreLabel", { name: entry.label })}
                onClick={() => onRestore(entry)}
              >
                {t("trash.restore")}
              </Button>
              {isAdmin && (
                <Button
                  requiresWrite
                  variant="danger"
                  type="button"
                  aria-label={t("trash.purgeLabel", { name: entry.label })}
                  onClick={() => onPurge(entry)}
                >
                  {t("trash.purge")}
                </Button>
              )}
            </td>
          </RowItem>
        ))}
</RowList>
      </tbody>
    </table>
  );
}
