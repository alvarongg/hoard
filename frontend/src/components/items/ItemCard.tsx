import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { Link } from "react-router-dom";
import type { CollectionItem, ItemCondition } from "../../types/item";
import { uploadUrl } from "../../services/imagesApi";
import { ItemBadges } from "./ItemBadges";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "./ItemOriginChips";
import { Money } from "../ui/Money";
import { cn } from "../../lib/utils";
import {
  CARD_ACTION,
  CARD_FOOTER,
  CARD_PRICE_BLOCK,
  CARD_SHELL_OWNED,
  CARD_TITLE,
} from "../../lib/layout";

interface ItemCardProps {
  item: CollectionItem;
  catalogTitle?: string;
  catalogName?: string;
  primaryImageUrl?: string;
  onEdit?: (id: string) => void;
  /** When set, the title links to the item page inside this collection. */
  collectionId?: string;
  className?: string;
}

const CONDITION_KEYS: Record<ItemCondition, string> = {
  sealed: "items.sealed",
  mint: "items.mint",
  near_mint: "items.nearMint",
  excellent: "items.excellent",
  good: "items.good",
  fair: "items.fair",
  poor: "items.poor",
};

export function ItemCard({
  item,
  catalogTitle,
  catalogName,
  primaryImageUrl,
  onEdit,
  collectionId,
  className,
}: ItemCardProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const headingId = `item-${item.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className={cn(CARD_SHELL_OWNED, className)}
    >
      <div className="mb-3 flex justify-center">
        <ItemCover
          src={
            primaryImageUrl ??
            (item.primaryImagePath ? uploadUrl(item.primaryImagePath) : item.catalogCoverImageUrl)
          }
          fallbackSrc={
            primaryImageUrl || item.primaryImagePath
              ? item.catalogCoverImageUrl
              : item.catalogCoverFallbackUrl
          }
          title={catalogTitle ?? item.catalogTitle ?? ""}
          size="fluid"
          className="max-w-[10rem]"
        />
      </div>
      <h3 id={headingId} className={CARD_TITLE}>
        {collectionId ? (
          <Link
            to={`/collections/${collectionId}/items/${item.id}`}
            className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {catalogTitle ?? item.catalogTitle ?? item.catalogItemId}
          </Link>
        ) : (
          (catalogTitle ?? item.catalogTitle ?? item.catalogItemId)
        )}
      </h3>
      <ItemOriginChips origin={item.origin} className="mt-1" />
      {!item.origin && (catalogName ?? item.catalogName) && (
        <p className="text-xs text-content-muted">
          {catalogName ?? item.catalogName}
        </p>
      )}
      <p className="mt-1 text-sm text-content-muted">
        {t("items.condition")}: {t(CONDITION_KEYS[item.condition])}
      </p>
      <ItemBadges item={item} />
      <div className={CARD_PRICE_BLOCK}>
        {item.purchasePrice !== null && (
          <p className="mt-1 text-sm text-content-muted">
            {t("items.price")}:{" "}
            <Money
              amount={item.purchasePrice}
              currency={item.purchaseCurrency}
              date={item.purchaseDate ?? undefined}
            />
          </p>
        )}
      </div>
      {onEdit && (
        <div className={CARD_FOOTER}>
          <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
            onClick={() => onEdit(item.id)}
            aria-label={t("items.edit")}
            className={CARD_ACTION.primary}
          >
            {t("common.edit")}
          </button>
        </div>
      )}
    </article>
  );
}
