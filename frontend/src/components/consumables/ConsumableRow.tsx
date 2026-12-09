import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../lib/consumables";
import { Button } from "../ui/Button";
import type { Consumable } from "../../types/consumable";
import type { ConsumableActions } from "./ConsumableCard";
import { CategoryBadge } from "./CategoryBadge";
import { ExpiryBadge, ReusableBadge } from "./ExpiryBadge";
import { ConsumablePhoto } from "./ConsumablePhoto";
import { StockStatusBadge } from "./StockStatusBadge";

interface ConsumableRowProps extends ConsumableActions {
  consumable: Consumable;
}

/** One line of the list view. Fixed row height keeps the list visually aligned. */
export function ConsumableRow({ consumable, onMove, onHistory, onEdit, onDelete }: ConsumableRowProps) {
  const { t, i18n } = useTranslation();
  const format = (n: number) => formatQuantity(n, i18n.language);
  return (
    <div className="grid min-h-[4rem] grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)_auto_auto] items-center gap-4 px-3 py-2 text-sm">
      <div className="flex min-w-0 items-center gap-3">
        <ConsumablePhoto consumable={consumable} className="h-10 w-10" />
        <span className="truncate font-medium text-content" title={consumable.name}>
          {consumable.name}
        </span>
      </div>
      <CategoryBadge category={consumable.category} />
      <span>
        <strong>{format(consumable.quantity)}</strong> {consumable.unit}
        <span className="block text-xs text-content-muted">
          {t("consumables.minStock")}: {format(consumable.minStock)}
        </span>
      </span>
      <span className="truncate text-content-muted" title={consumable.locationPath ?? undefined}>
        {consumable.locationPath ?? t("consumables.noLocation")}
      </span>
      <div className="flex flex-col items-start gap-1">
        <StockStatusBadge consumable={consumable} />
        <ReusableBadge consumable={consumable} />
        <ExpiryBadge consumable={consumable} />
      </div>
      <div className="flex gap-2">
        <Button variant="primary" requiresWrite onClick={() => onMove(consumable)} aria-label={t("consumables.moveFor", { name: consumable.name })}>
          {t("consumables.move")}
        </Button>
        <Button variant="secondary" onClick={() => onHistory(consumable)} aria-label={t("consumables.historyFor", { name: consumable.name })}>
          {t("consumables.history")}
        </Button>
        <Button requiresWrite variant="secondary" onClick={() => onEdit(consumable)} aria-label={t("consumables.editFor", { name: consumable.name })}>
          {t("common.edit")}
        </Button>
        <Button requiresWrite variant="danger" onClick={() => onDelete(consumable)} aria-label={t("consumables.deleteFor", { name: consumable.name })}>
          {t("common.delete")}
        </Button>
      </div>
    </div>
  );
}
