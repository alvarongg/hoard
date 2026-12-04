import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { useWishlist } from "../../hooks/useWishlist";
import {
  CARD_PRICE_BLOCK,
  COLLECTION_WISHLIST_HASH,
  HORIZONTAL_CARD_GRID,
  HORIZONTAL_CARD_WISHLIST,
} from "../../lib/layout";
import { FadeIn } from "../motion";
import { Button } from "../ui/Button";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "../items/ItemOriginChips";
import { LowestSightingSummary } from "../wishlist/LowestSightingSummary";
import { AddToWishlistDialog } from "./AddToWishlistDialog";

interface WishlistInCollectionProps {
  collectionId: string;
  /** Text typed in the unified search box; narrows the wishlist cards too. */
  query: string;
}

/**
 * Wishlist entries of a collection, shown inside it as grey cards with a
 * "Wishlist" badge. Each card opens the wishlist entry (not a collection item).
 */
export function WishlistInCollection({ collectionId, query }: WishlistInCollectionProps) {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const [visible, setVisible] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data: entries = [] } = useWishlist({ collectionId });

  useEffect(() => {
    if (hash !== `#${COLLECTION_WISHLIST_HASH}`) return;
    document.getElementById(COLLECTION_WISHLIST_HASH)?.scrollIntoView?.({ block: "start" });
  }, [hash]);

  const needle = query.trim().toLowerCase();
  const shown = entries.filter((e) => !needle || (e.catalogTitle ?? "").toLowerCase().includes(needle));

  return (
    <div
      id={COLLECTION_WISHLIST_HASH}
      role="group"
      aria-label={t("collectionWishlist.title")}
      className="mt-4 scroll-mt-4 max-sm:mt-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => setVisible(e.target.checked)}
          />
          {t("collectionWishlist.show", { count: entries.length })}
        </label>
        <Button requiresWrite type="button" variant="secondary" onClick={() => setDialogOpen(true)}>
          {t("collectionWishlist.add")}
        </Button>
      </div>

      {visible && shown.length > 0 && (
        <ul className={`mt-3 ${HORIZONTAL_CARD_GRID}`}>
          {shown.map((entry) => (
            <li key={entry.id} className="h-full">
              <FadeIn className="h-full">
                <article
                  aria-label={entry.catalogTitle ?? entry.id.slice(0, 8)}
                  className={`${HORIZONTAL_CARD_WISHLIST} hover:bg-surface-strong focus-within:ring-2 focus-within:ring-accent`}
                >
                  <span className="absolute right-2 top-2 z-10 rounded-full bg-black/75 px-2 py-0.5 text-xs font-semibold text-white">
                    {t("collectionWishlist.badge")}
                  </span>
                  <ItemCover
                    src={entry.catalogCoverImageUrl}
                    fallbackSrc={entry.catalogCoverFallbackUrl}
                    title={entry.catalogTitle ?? ""}
                    size="md"
                  />
                  <div className="flex min-w-0 flex-1 flex-col space-y-1">
                    <Link
                      to={`/wishlist/${entry.id}`}
                      className="block min-w-0 space-y-1 rounded hover:underline focus:outline-none focus:ring-2 focus:ring-accent"
                    >
                      <h3 className="truncate pr-20 font-semibold">
                        {entry.catalogTitle ?? entry.id.slice(0, 8)}
                      </h3>
                      <ItemOriginChips origin={entry.origin} />
                    </Link>
                    <div className={`mt-auto pt-1 ${CARD_PRICE_BLOCK}`}>
                      <LowestSightingSummary item={entry} />
                    </div>
                  </div>
                </article>
              </FadeIn>
            </li>
          ))}
        </ul>
      )}

      <AddToWishlistDialog
        collectionId={collectionId}
        isOpen={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
