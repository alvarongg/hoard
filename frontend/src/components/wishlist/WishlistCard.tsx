import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "../items/ItemOriginChips";
import { Money } from "../ui/Money";
import { Link } from "react-router-dom";
import { navigateOnRowClick } from "../../lib/rowNavigation";
import type { WishlistItem } from "../../types/wishlist";
import { Badge } from "../ui/Badge";
import { CARD_ACTION, CARD_FOOTER, CARD_PRICE_BLOCK, CARD_SHELL } from "../../lib/layout";
import { PriorityBadge } from "./PriorityBadge";
import { UrgencyBadge } from "./UrgencyBadge";
import { OwnershipNotice } from "./OwnershipNotice";
import { WishlistCollectionChips } from "./WishlistCollectionChips";
import { LowestSightingSummary } from "./LowestSightingSummary";

/** Defaults are not shown on cards: only values that differ carry information. */
const DEFAULT_PRIORITY = 3;
const DEFAULT_URGENCY = "medium";

interface WishlistCardProps {
  item: WishlistItem;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onView: (id: string) => void;
  onAddOwnedCopy?: (wishlistId: string, collectionItemId: string) => void;
  busy?: boolean;
}

/**
 * WishlistCard - Card component for displaying a wishlist item.
 *
 * Features:
 * - Displays priority and urgency badges
 * - Shows budget, condition, and notes
 * - Edit, delete, and view details actions
 * - Acquired status indicator
 */
export function WishlistCard({ item, onEdit, onDelete, onView, onAddOwnedCopy, busy }: WishlistCardProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const headingId = `wishlist-item-${item.id}`;

  return (
    <article
      aria-labelledby={headingId}
      onClick={navigateOnRowClick(() => onView(item.id))}
      className={`${CARD_SHELL} cursor-pointer transition-shadow hover:shadow-md ${
        item.isAcquired
          ? "border-success-soft-border bg-success-soft"
          : "border-border bg-surface"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <ItemCover
          src={item.catalogCoverImageUrl}
          fallbackSrc={item.catalogCoverFallbackUrl}
          title={item.catalogTitle ?? ""}
          size="square"
          blurredFill
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 id={headingId} className="line-clamp-2 break-words text-lg font-semibold leading-7 text-content">
              <Link
                to={`/wishlist/${item.id}`}
                className="inline-block rounded py-2 hover:underline focus:outline-none focus:ring-2 focus:ring-accent sm:py-0"
              >
                {item.catalogTitle ?? t("wishlist.itemTitle", { id: item.id.slice(0, 8) })}
              </Link>
            </h2>
            {item.isAcquired && (
              <Badge label={t("wishlist.acquired")} tone="success" pop />
            )}
          </div>

          <ItemOriginChips origin={item.origin} className="mt-1" />

          <div className="mt-2 flex flex-wrap gap-2">
            {item.priority !== DEFAULT_PRIORITY && <PriorityBadge priority={item.priority} />}
            {item.urgency !== DEFAULT_URGENCY && <UrgencyBadge urgency={item.urgency} />}
            {(item.pendingImages ?? 0) > 0 && item.catalogId && (
              <Link to={`/catalogs/${item.catalogId}/items/${item.catalogItemId}`}>
                <Badge label={t("wishlist.pendingImages", { count: item.pendingImages })} tone="warning" />
              </Link>
            )}
            {!item.isActive && (
              <Badge label={t("wishlist.inactive")} tone="neutral" />
            )}
          </div>
        </div>
      </div>

      <WishlistCollectionChips collections={item.collections} />

      <OwnershipNotice item={item} onAddCopy={onAddOwnedCopy} busy={busy} />

      <div className={`mt-3 ${CARD_PRICE_BLOCK}`}>
        <LowestSightingSummary item={item} />
      </div>

      <div className="mt-3 space-y-1 text-sm text-content-muted">
        {item.maxPrice !== null && (
          <p>
            <span className="font-medium">{t("wishlist.budget")}:</span>{" "}
            <Money amount={item.maxPrice} currency={item.currency} />
          </p>
        )}

        {item.desiredCondition && (
          <p>
            <span className="font-medium">{t("wishlist.condition")}:</span>{" "}
            {item.desiredCondition}
          </p>
        )}

        {item.mustBeComplete && (
          <p className="flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-success-fg" aria-hidden="true" focusable="false">
              <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
            </svg>
            <span>{t("wishlist.mustBeComplete")}</span>
          </p>
        )}

        {item.notes && (
          <p className="mt-2 italic text-content-muted line-clamp-2">
            {item.notes}
          </p>
        )}
      </div>

      <div className={CARD_FOOTER}>
        <Link
          to={`/wishlist/${item.id}`}
          onClick={() => onView(item.id)}
          className={CARD_ACTION.neutral}
          aria-label={t("wishlist.viewDetails")}
        >
          {t("common.view")}
        </Link>
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          onClick={() => onEdit(item.id)}
          className={CARD_ACTION.primary}
          aria-label={t("wishlist.edit")}
        >
          {t("common.edit")}
        </button>
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          onClick={() => onDelete(item.id)}
          className={CARD_ACTION.danger}
          aria-label={t("wishlist.delete")}
        >
          {t("common.delete")}
        </button>
      </div>
    </article>
  );
}
