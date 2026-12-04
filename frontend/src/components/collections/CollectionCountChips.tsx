import { Heart, Package } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { COLLECTION_WISHLIST_HASH } from "../../lib/layout";
import { cn } from "../../lib/utils";
import { AnimatedNumber } from "../motion";

interface CollectionCountChipsProps {
  collectionId: string;
  itemCount: number;
  wishlistCount: number;
}

const CHIP =
  "inline-flex h-7 items-center justify-center gap-1.5 rounded-full max-md:h-11 max-md:min-w-11 border px-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-1";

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
          className={cn(CHIP, "border-border-strong bg-surface-muted text-content hover:bg-surface-strong")}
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
