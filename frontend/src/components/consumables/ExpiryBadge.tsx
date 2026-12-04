import { useTranslation } from "react-i18next";
import { Badge } from "../ui/Badge";
import type { Consumable } from "../../types/consumable";

/** Expiry chip (expired / soon / ok). Text and icon carry the meaning, not only colour. */
export function ExpiryBadge({ consumable }: { consumable: Pick<Consumable, "expiryStatus" | "expiresOn" | "daysToExpiry"> }) {
  const { t } = useTranslation();
  const { expiryStatus, expiresOn, daysToExpiry } = consumable;
  if (expiryStatus === "none" || !expiresOn) return null;
  if (expiryStatus === "expired") {
    return <Badge tone="danger" icon="⌛" label={t("consumables.expiry.expired", { date: expiresOn })} pop />;
  }
  if (expiryStatus === "soon") {
    return <Badge tone="warning" icon="⏳" label={t("consumables.expiry.soon", { date: expiresOn, days: daysToExpiry ?? 0 })} pop />;
  }
  return <Badge tone="neutral" icon="📅" label={t("consumables.expiry.ok", { date: expiresOn })} />;
}

/** "Reusable: not deducted" chip for tools. */
export function ReusableBadge({ consumable }: { consumable: Pick<Consumable, "consumesOnUse"> }) {
  const { t } = useTranslation();
  if (consumable.consumesOnUse) return null;
  return <Badge tone="neutral" icon="♻" label={t("consumables.reusableBadge")} />;
}
