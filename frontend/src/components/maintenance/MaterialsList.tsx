import { useTranslation } from "react-i18next";
import { formatQuantity } from "../../lib/consumables";
import { Badge } from "../ui/Badge";
import type { MaintenanceMaterial } from "../../types/maintenance";

interface MaterialsListProps {
  materials: MaintenanceMaterial[] | undefined;
  /** Compact single-line variant for calendar cells. */
  compact?: boolean;
}

/** Materials of a task. Flags shortages and consumables that no longer exist. */
export function MaterialsList({ materials, compact = false }: MaterialsListProps) {
  const { t, i18n } = useTranslation();
  if (!materials || materials.length === 0) return null;
  return (
    <ul aria-label={t("maintenance.materials.title")} className={compact ? "text-xs" : "flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700"}>
      {materials.map((m) => (
        <li key={`${m.consumableId}-${m.name}`} className="flex items-center gap-1">
          <span>
            {m.name} × {formatQuantity(m.quantity, i18n.language)} {m.unit}
          </span>
          {m.consumableDeleted && <Badge tone="neutral" label={t("maintenance.materials.deleted")} />}
          {m.reusable && <Badge tone="neutral" icon="♻" label={t("maintenance.materials.reusable")} />}
          {m.reusable && m.shortage && (
            <Badge tone="danger" icon="⚠" label={t("maintenance.materials.toolUnavailable")} />
          )}
          {m.expired && (
            <Badge tone="danger" icon="⌛" label={t("maintenance.materials.expired", { date: m.expiresOn ?? "" })} />
          )}
          {m.shortage && !m.reusable && (
            <Badge
              tone="danger"
              icon="⚠"
              label={t("maintenance.materials.short", { available: formatQuantity(m.available ?? 0, i18n.language) })}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
