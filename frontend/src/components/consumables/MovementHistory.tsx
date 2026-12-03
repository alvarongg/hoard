import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../lib/consumables";
import { ListSkeleton } from "../motion";
import { useConsumableMovements } from "../../hooks/useConsumables";
import { ErrorMessage } from "../ui/ErrorMessage";
import type { Consumable } from "../../types/consumable";

/** Stock history of one consumable, newest first. */
export function MovementHistory({ consumable }: { consumable: Consumable }) {
  const { t, i18n } = useTranslation();
  const { data = [], isLoading, isError } = useConsumableMovements(consumable.id);
  if (isLoading) return <ListSkeleton rows={3} />;
  if (isError) return <ErrorMessage message={t("errors.loadFailed")} />;
  if (data.length === 0) return <p className="text-sm text-content-muted">{t("consumables.noMovements")}</p>;
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{t("consumables.historyTitle", { name: consumable.name })}</caption>
      <thead>
        <tr>
          <th scope="col" className="py-1">{t("consumables.date")}</th>
          <th scope="col">{t("consumables.kind")}</th>
          <th scope="col" className="text-right">{t("consumables.change")}</th>
          <th scope="col" className="text-right">{t("consumables.balance")}</th>
          <th scope="col">{t("consumables.reason")}</th>
        </tr>
      </thead>
      <tbody>
        {data.map((m) => (
          <tr key={m.id} className="border-t border-border">
            <td className="py-1">{m.occurredOn}</td>
            <td>{t(`consumables.kinds.${m.kind}`)}</td>
            <td className="text-right">
              {m.delta > 0 ? "+" : ""}{formatQuantity(m.delta, i18n.language)}
            </td>
            <td className="text-right">{formatQuantity(m.quantityAfter, i18n.language)}</td>
            <td>
              {m.reason}
              {m.maintenanceId && <span className="ml-1 text-xs text-content-muted">({t("consumables.fromMaintenance")})</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
