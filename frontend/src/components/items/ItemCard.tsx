import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { CollectionItem, ItemCondition } from "../../types/item";
import { uploadUrl } from "../../services/imagesApi";
import { ItemBadges } from "./ItemBadges";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "./ItemOriginChips";
import { Money } from "../ui/Money";

interface ItemCardProps {
  item: CollectionItem;
  catalogTitle?: string;
  catalogName?: string;
  primaryImageUrl?: string;
  onEdit?: (id: string) => void;
  /** When set, the title links to the item page inside this collection. */
  collectionId?: string;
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
}: ItemCardProps) {
  const { t } = useTranslation();
  const headingId = `item-${item.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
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
          size="lg"
        />
      </div>
      <h3 id={headingId} className="text-base font-semibold text-gray-900">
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
        <p className="text-xs text-gray-400">
          {catalogName ?? item.catalogName}
        </p>
      )}
      <p className="mt-1 text-sm text-gray-500">
        {t("items.condition")}: {t(CONDITION_KEYS[item.condition])}
      </p>
      <ItemBadges item={item} />
      {item.purchasePrice !== null && (
        <p className="mt-1 text-sm text-gray-600">
          {t("items.price")}:{" "}
          <Money
            amount={item.purchasePrice}
            currency={item.purchaseCurrency}
            date={item.purchaseDate ?? undefined}
          />
        </p>
      )}
      {onEdit && (
        <button
          onClick={() => onEdit(item.id)}
          aria-label={t("items.edit")}
          className="mt-2 rounded-md bg-blue-600 px-3 py-1 text-sm text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
        >
          {t("common.edit")}
        </button>
      )}
    </article>
  );
}
