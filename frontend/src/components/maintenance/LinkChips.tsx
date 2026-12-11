import { ShoppingCart } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { MaintenanceLink } from "../../types/maintenance";
import { KIND_ICONS, linkLabel } from "./linkKinds";

/** Icon + count of a task's links (calendar / agenda / list rows). */
export function LinkCount({ links }: { links: MaintenanceLink[] | undefined }) {
  const { t } = useTranslation();
  if (!links || links.length === 0) return null;
  const Icon = KIND_ICONS[links[0]?.kind ?? "other"];
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      <span aria-hidden="true">{links.length}</span>
      <span className="sr-only">{t("maintenance.links.count", { count: links.length })}</span>
    </span>
  );
}

/** "Buy" shortcuts: the purchase links of a task, next to its materials. */
export function BuyShortcuts({ links }: { links: MaintenanceLink[] | undefined }) {
  const { t } = useTranslation();
  const purchases = (links ?? []).filter((l) => l.kind === "purchase");
  if (purchases.length === 0) return null;
  return (
    <ul aria-label={t("maintenance.links.kinds.purchase")} className="flex flex-wrap gap-2">
      {purchases.map((l) => (
        <li key={l.id}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-2 text-sm text-accent-fg underline sm:min-h-0"
          >
            <ShoppingCart aria-hidden="true" className="h-4 w-4" />
            {t("maintenance.links.buy")}: {linkLabel(l)}
            <span className="sr-only"> ({t("maintenance.links.opensNewTab")})</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
