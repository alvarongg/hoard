import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { useWishlist } from "../../hooks/useWishlist";
import { CARD_PRICE_BLOCK, CARD_SHELL_WISHLIST, CARD_TITLE, ITEM_CARD_GRID } from "../../lib/layout";
import { FadeIn } from "../motion";
import { Button } from "../ui/Button";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "../items/ItemOriginChips";
import { LowestSightingSummary } from "../wishlist/LowestSightingSummary";
import { COLLECTION_WISHLIST_HASH } from "./CollectionCountChips";
import { AddToWishlistDialog } from "./AddToWishlistDialog";

/** Same title metrics as the owned card (ItemCard), on the grey surface. */
const CARD_TITLE_ON_GREY = CARD_TITLE.replace("text-gray-900", "text-gray-800");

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
      className="mt-4 scroll-mt-4"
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
        <Button type="button" variant="secondary" onClick={() => setDialogOpen(true)}>
          {t("collectionWishlist.add")}
        </Button>
      </div>

      {visible && shown.length > 0 && (
        <ul className={`mt-3 ${ITEM_CARD_GRID}`}>
          {shown.map((entry) => (
            <li key={entry.id} className="h-full">
              <FadeIn className="h-full">
                <article
                  aria-label={entry.catalogTitle ?? entry.id.slice(0, 8)}
                  className={`${CARD_SHELL_WISHLIST} relative hover:bg-gray-300 focus-within:ring-2 focus-within:ring-accent`}
                >
                  <span className="absolute right-2 top-2 z-10 rounded-full bg-gray-700 px-2 py-0.5 text-xs font-semibold text-white">
                    {t("collectionWishlist.badge")}
                  </span>
                  <Link
                    to={`/wishlist/${entry.id}`}
                    className="flex flex-col rounded focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <div className="mb-3 flex justify-center">
                      <ItemCover
                        src={entry.catalogCoverImageUrl}
                        fallbackSrc={entry.catalogCoverFallbackUrl}
                        title={entry.catalogTitle ?? ""}
                        size="fluid"
                        className="max-w-[10rem]"
                      />
                    </div>
                    <span className={CARD_TITLE_ON_GREY}>
                      {entry.catalogTitle ?? entry.id.slice(0, 8)}
                    </span>
                    <ItemOriginChips origin={entry.origin} className="mt-1" />
                  </Link>
                  <div className={`mt-auto pt-2 ${CARD_PRICE_BLOCK}`}>
                    <LowestSightingSummary item={entry} />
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
