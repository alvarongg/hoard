import { Heart, Package } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { AnimatedNumber } from "../motion";

/** Hash of the wishlist section inside the collection page. */
export const COLLECTION_WISHLIST_HASH = "collection-wishlist";

interface CollectionCountChipsProps {
  collectionId: string;
  itemCount: number;
  wishlistCount: number;
}

const CHIP =
  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-1";

/** Item and wishlist counters of a collection card; each links to its section. */
export function CollectionCountChips({
  collectionId,
  itemCount,
  wishlistCount,
}: CollectionCountChipsProps) {
  const { t } = useTranslation();
  const base = `/collections/${collectionId}`;

  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label={t("collections.counts.label")}>
      <li>
        <Link
          to={base}
          aria-label={t("collections.counts.items", { count: itemCount })}
          className={cn(CHIP, "border-gray-300 bg-gray-100 text-gray-800 hover:bg-gray-200")}
        >
          <Package size={14} aria-hidden="true" />
          <AnimatedNumber value={itemCount} />
        </Link>
      </li>
      <li>
        <Link
          to={`${base}#${COLLECTION_WISHLIST_HASH}`}
          aria-label={t("collections.counts.wishlist", { count: wishlistCount })}
          className={cn(CHIP, "border-pink-200 bg-pink-50 text-pink-800 hover:bg-pink-100")}
        >
          <Heart size={14} aria-hidden="true" />
          <AnimatedNumber value={wishlistCount} />
        </Link>
      </li>
    </ul>
  );
}
