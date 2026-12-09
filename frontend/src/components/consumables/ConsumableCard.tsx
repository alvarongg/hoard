import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { HOVER_LIFT_PX, SPRING } from "../../lib/motion";
import { formatQuantity } from "../../lib/consumables";
import { AnimatedNumber } from "../motion";
import { Button } from "../ui/Button";
import type { Consumable } from "../../types/consumable";
import { CategoryBadge } from "./CategoryBadge";
import { ExpiryBadge, ReusableBadge } from "./ExpiryBadge";
import { ConsumablePhoto } from "./ConsumablePhoto";
import { StockStatusBadge } from "./StockStatusBadge";

export interface ConsumableActions {
  onMove: (consumable: Consumable) => void;
  onHistory: (consumable: Consumable) => void;
  onEdit: (consumable: Consumable) => void;
  onDelete: (consumable: Consumable) => void;
}

interface ConsumableCardProps extends ConsumableActions {
  consumable: Consumable;
}

/** Same-height card: the notes block reserves its space and actions stick to the bottom. */
export function ConsumableCard({ consumable, onMove, onHistory, onEdit, onDelete }: ConsumableCardProps) {
  const { t, i18n } = useTranslation();
  const titleId = `consumable-${consumable.id}`;
  const format = (n: number) => formatQuantity(n, i18n.language);

  return (
    <motion.article
      whileHover={{ y: HOVER_LIFT_PX }}
      transition={SPRING}
      aria-labelledby={titleId}
      className="flex h-full flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <ConsumablePhoto consumable={consumable} />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-base font-semibold text-content" title={consumable.name}>
            {consumable.name}
          </h2>
          <div className="mt-1 flex flex-wrap gap-1">
            <CategoryBadge category={consumable.category} />
            <StockStatusBadge consumable={consumable} />
            <ReusableBadge consumable={consumable} />
            <ExpiryBadge consumable={consumable} />
          </div>
        </div>
      </div>
      <p className="text-2xl font-bold text-content">
        <AnimatedNumber value={consumable.quantity} format={format} />{" "}
        <span className="text-sm font-normal text-content-muted">{consumable.unit}</span>
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm text-content-muted">
        <dt>{t("consumables.minStock")}</dt>
        <dd className="text-right">{format(consumable.minStock)} {consumable.unit}</dd>
        <dt>{t("consumables.location")}</dt>
        <dd className="truncate text-right" title={consumable.locationPath ?? undefined}>
          {consumable.locationPath ?? t("consumables.noLocation")}
        </dd>
      </dl>
      {consumable.notes && <p className="line-clamp-2 text-sm text-content-muted">{consumable.notes}</p>}
      <div className="mt-auto flex flex-wrap gap-2">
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
    </motion.article>
  );
}
