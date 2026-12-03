import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ItemCover } from "../ui/ItemCover";
import { formatCurrency } from "../../lib/money";
import type { WishlistItem } from "../../types/wishlist";

/** Rows rendered per step: keeps the DOM small with hundreds of entries. */
export const MOBILE_PAGE_SIZE = 30;

type Translate = (key: string, options?: Record<string, unknown>) => string;

function platformLine(item: WishlistItem): string {
  const o = item.origin;
  return [o?.platform ?? o?.subCategory, o?.region, o?.language].filter(Boolean).join(" · ");
}

function priceLine(item: WishlistItem): string {
  const low = item.lowestSighting;
  if (low) return formatCurrency(low.price, low.currency ?? "USD");
  const ref = item.pricechartingReference;
  if (ref) return `${formatCurrency(ref.price, ref.currency)} · PriceCharting`;
  return "";
}

function statusLabel(item: WishlistItem, t: Translate): { text: string; owned: boolean } {
  const own = item.ownership;
  if (item.isAcquired || (own?.state === "owned" && own.inCollection)) {
    return { text: t("wishlist.mobile.owned"), owned: true };
  }
  if (own?.state === "owned") return { text: t("wishlist.mobile.ownedElsewhere"), owned: true };
  return { text: t("wishlist.mobile.seeking"), owned: false };
}

function Row({ item }: { item: WishlistItem }) {
  const { t } = useTranslation();
  const title = item.catalogTitle ?? t("wishlist.itemTitle", { id: item.id.slice(0, 8) });
  const price = priceLine(item);
  const status = statusLabel(item, t);
  const sub = platformLine(item);
  return (
    <li>
      <Link
        to={`/wishlist/${item.id}`}
        className="flex min-h-[4.5rem] items-center gap-3 px-3 py-2 active:bg-surface-muted"
      >
        <ItemCover
          src={item.catalogCoverImageUrl}
          fallbackSrc={item.catalogCoverFallbackUrl}
          title=""
          size="sm"
        />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-base font-semibold leading-snug">{title}</span>
          {sub && <span className="block break-words text-sm text-content-muted">{sub}</span>}
          {price && <span className="block break-words text-base font-medium">{price}</span>}
        </span>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-medium ${
            status.owned ? "bg-success-soft text-success-soft-fg" : "bg-warning-soft text-warning-soft-fg"
          }`}
        >
          {status.text}
        </span>
      </Link>
    </li>
  );
}

interface WishlistMobileListProps {
  items: WishlistItem[];
}

/** Compact phone list: cover, title, platform/region, lowest price, have/seeking. Whole row opens the item. */
export function WishlistMobileList({ items }: WishlistMobileListProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(MOBILE_PAGE_SIZE);
  const visible = items.slice(0, shown);
  const remaining = items.length - visible.length;
  return (
    <div>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
        {visible.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setShown((n) => n + MOBILE_PAGE_SIZE)}
          className="mt-3 min-h-12 w-full rounded-lg border border-border text-base font-medium"
        >
          {t("wishlist.mobile.showMore", { count: remaining })}
        </button>
      )}
    </div>
  );
}
