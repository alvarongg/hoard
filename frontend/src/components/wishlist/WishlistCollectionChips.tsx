import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { WishlistCollectionRef } from "../../types/wishlist";

interface WishlistCollectionChipsProps {
  collections: WishlistCollectionRef[] | undefined;
}

/** The collections a wishlist entry is sought for, as links. */
export function WishlistCollectionChips({ collections }: WishlistCollectionChipsProps) {
  const { t } = useTranslation();
  if (!collections || collections.length === 0) return null;

  return (
    <ul
      aria-label={t("wishlist.collections.label")}
      className="mt-2 flex list-none flex-wrap gap-1.5 p-0"
    >
      {collections.map((c) => (
        <li key={c.id}>
          <Link
            to={`/collections/${c.id}`}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface-muted px-3 py-0.5 text-sm font-medium sm:min-h-0 sm:px-2.5 sm:text-xs text-content hover:bg-surface focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
