import { useTranslation } from "react-i18next";
import { Badge } from "../ui/Badge";
import type { Consumable } from "../../types/consumable";

/** Out / low badge. Text and icon carry the meaning, not only the colour. */
export function StockStatusBadge({ consumable }: { consumable: Pick<Consumable, "isLow" | "isOut"> }) {
  const { t } = useTranslation();
  if (consumable.isLow && consumable.isOut) {
    return <Badge tone="danger" icon="⚠" label={t("consumables.status.out")} pop />;
  }
  if (consumable.isLow) {
    return <Badge tone="warning" icon="⚠" label={t("consumables.status.low")} pop />;
  }
  return <Badge tone="success" icon="✓" label={t("consumables.status.ok")} />;
}
