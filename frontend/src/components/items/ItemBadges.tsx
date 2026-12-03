import { useTranslation } from "react-i18next";
import type { CollectionItem } from "../../types/item";
import { SUMMARY_KEYS, heldLabel, improveLabel } from "../../lib/parts";

interface ItemBadgesProps {
  item: CollectionItem;
}

const BASE = "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium";

/**
 * Status chips of an owned copy: parts summary (Sellado / CIB / Suelto...),
 * "Incompleto" (red, only when the goal is on), "A mejorar" (orange), authenticity,
 * and "Adquirido desde wishlist". Meaning is always carried by the text.
 */
export function ItemBadges({ item }: ItemBadgesProps) {
  const { t, i18n } = useTranslation();
  const summary = item.partsSummary;
  const authenticity = item.authenticity ?? (item.isAuthentic ? "original" : "bootleg");
  return (
    <ul className="mt-2 flex flex-wrap gap-1" aria-label={t("parts.badges")}>
      {summary && (
        <li>
          <span className={`${BASE} border-border bg-surface-muted text-content`}>
            {t(SUMMARY_KEYS[summary.code])}
          </span>
        </li>
      )}
      {item.toComplete && (
        <li>
          <span
            data-testid="badge-incomplete"
            className={`${BASE} border-danger-soft-border bg-danger-soft text-danger-soft-fg`}
          >
            {t("parts.incomplete")}
            {summary ? ` · ${heldLabel(t, i18n.language, summary.held)}` : ""}
          </span>
        </li>
      )}
      {item.toImprove && (
        <li>
          <span
            data-testid="badge-improve"
            className={`${BASE} border-warning-soft-border bg-warning-soft text-warning-soft-fg`}
          >
            {t("parts.toImprove")}
            {item.improveParts?.length ? ` · ${improveLabel(t, item)}` : ""}
          </span>
        </li>
      )}
      {authenticity !== "original" && (
        <li>
          <span className={`${BASE} border-warning-soft-border bg-warning-soft text-warning-soft-fg`}>
            {t(`parts.authenticity.${authenticity}`)}
          </span>
        </li>
      )}
      {item.fromWishlist && (
        <li>
          <span className={`${BASE} border-success-soft-border bg-success-soft text-success-soft-fg`}>
            {t("parts.fromWishlist")}
          </span>
        </li>
      )}
    </ul>
  );
}
