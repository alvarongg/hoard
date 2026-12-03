import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useWishlist } from "../../hooks/useWishlist";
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
  const [visible, setVisible] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data: entries = [] } = useWishlist({ collectionId });

  const needle = query.trim().toLowerCase();
  const shown = entries.filter((e) => !needle || (e.catalogTitle ?? "").toLowerCase().includes(needle));

  return (
    <div role="group" aria-label={t("collectionWishlist.title")} className="mt-4">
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
        <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((entry) => (
            <li key={entry.id}>
              <FadeIn>
                <div className="relative rounded-lg border border-gray-300 bg-gray-200 p-3 text-gray-800 hover:bg-gray-300 focus-within:ring-2 focus-within:ring-accent">
                  <span className="absolute right-2 top-2 rounded-full bg-gray-700 px-2 py-0.5 text-xs font-semibold text-white">
                    {t("collectionWishlist.badge")}
                  </span>
                  <Link
                    to={`/wishlist/${entry.id}`}
                    className="flex gap-3 rounded focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <ItemCover
                      src={entry.catalogCoverImageUrl}
                      fallbackSrc={entry.catalogCoverFallbackUrl}
                      title={entry.catalogTitle ?? ""}
                      size="md"
                    />
                    <div className="min-w-0 flex-1 space-y-1 pt-5">
                      <span className="block font-semibold">
                        {entry.catalogTitle ?? entry.id.slice(0, 8)}
                      </span>
                      <ItemOriginChips origin={entry.origin} />
                    </div>
                  </Link>
                  <div className="mt-2">
                    <LowestSightingSummary item={entry} />
                  </div>
                </div>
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
