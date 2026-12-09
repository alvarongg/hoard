import { formatDateTime } from "../../lib/format";
import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { Link, useNavigate } from "react-router-dom";
import { RowItem, RowList } from "../motion";
import { ItemCover } from "../ui/ItemCover";
import { Badge } from "../ui/Badge";
import { ItemOriginChips } from "../items/ItemOriginChips";
import { NativePrice } from "../priceWatch/NativePrice";
import { StockBadge } from "../priceWatch/StockBadge";
import { Money } from "../ui/Money";
import { PriorityBadge } from "./PriorityBadge";
import { UrgencyBadge } from "./UrgencyBadge";
import { WishlistCollectionChips } from "./WishlistCollectionChips";
import { LowestSightingSummary } from "./LowestSightingSummary";
import { navigateOnRowClick } from "../../lib/rowNavigation";
import type { SortDirection, WishlistSortKey } from "../../lib/wishlistList";
import type { StockStatus } from "../../types/priceWatch";
import type { WishlistItem } from "../../types/wishlist";

interface WishlistListViewProps {
  items: WishlistItem[];
  sortKey: WishlistSortKey;
  sortDirection: SortDirection;
  onSort: (key: WishlistSortKey) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

interface Column {
  key: WishlistSortKey | null;
  label: string;
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

/** Dense, sortable table of the wishlist; the whole row opens the item. */
export function WishlistListView({
  items,
  sortKey,
  sortDirection,
  onSort,
  onEdit,
  onDelete,
}: WishlistListViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const columns: Column[] = [
    { key: null, label: t("wishlist.list.cover") },
    { key: "title", label: t("wishlist.list.title") },
    { key: null, label: t("wishlist.list.category") },
    { key: null, label: t("wishlist.list.collections") },
    { key: "priority", label: t("wishlist.list.priority") },
    { key: "urgency", label: t("wishlist.list.urgency") },
    { key: "maxPrice", label: t("wishlist.list.maxPrice") },
    { key: "bestPrice", label: t("wishlist.list.bestPrice") },
    { key: "lastRead", label: t("wishlist.list.lastRead") },
    { key: null, label: t("wishlist.list.status") },
    { key: null, label: t("wishlist.list.actions") },
  ];

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[64rem] text-left text-sm">
        <caption className="sr-only">{t("wishlist.title")}</caption>
        <thead className="bg-surface-muted text-xs uppercase text-content-muted">
          <tr>
            {columns.map((col) => (
              <th
                key={col.label}
                scope="col"
                className="px-3 py-2 font-medium"
                aria-sort={col.key && col.key === sortKey ? ARIA_SORT[sortDirection] : undefined}
              >
                {col.key ? (
                  <button
                    type="button"
                    onClick={() => onSort(col.key as WishlistSortKey)}
                    className="inline-flex items-center gap-1 rounded uppercase focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    {col.label}
                    <span aria-hidden="true">
                      {col.key === sortKey ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                    </span>
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <RowList count={items.length}>
            {items.map((item, index) => (
              <ListRow
                key={item.id}
                item={item}
                index={index}
                count={items.length}
                onOpen={() => navigate(`/wishlist/${item.id}`)}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </RowList>
        </tbody>
      </table>
    </div>
  );
}

interface ListRowProps {
  item: WishlistItem;
  index: number;
  count: number;
  onOpen: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

function ListRow({ item, index, count, onOpen, onEdit, onDelete }: ListRowProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const title = item.catalogTitle ?? t("wishlist.itemTitle", { id: item.id.slice(0, 8) });
  const offer = item.bestOffer;
  return (
    <RowItem
      as="tr"
      index={index}
      count={count}
      className={`cursor-pointer border-t border-border align-middle hover:bg-surface-muted ${
        item.isAcquired ? "bg-success-soft" : ""
      }`}
      onClick={navigateOnRowClick(onOpen)}
    >
      <td className="px-3 py-2">
        <ItemCover
          src={item.catalogCoverImageUrl}
          fallbackSrc={item.catalogCoverFallbackUrl}
          title=""
          size="sm"
        />
      </td>
      <th scope="row" className="px-3 py-2 font-semibold">
        <Link
          to={`/wishlist/${item.id}`}
          className="rounded text-content hover:underline focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {title}
        </Link>
      </th>
      <td className="px-3 py-2">
        <ItemOriginChips origin={item.origin} />
      </td>
      <td className="px-3 py-2">
        <WishlistCollectionChips collections={item.collections} />
      </td>
      <td className="px-3 py-2">
        <PriorityBadge priority={item.priority} />
      </td>
      <td className="px-3 py-2">
        <UrgencyBadge urgency={item.urgency} />
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        {item.maxPrice !== null ? <Money amount={item.maxPrice} currency={item.currency} /> : "—"}
      </td>
      <td className="px-3 py-2">
        {item.lowestSighting || item.pricechartingReference ? (
          <LowestSightingSummary item={item} compact />
        ) : offer ? (
          <div className="flex flex-col items-start gap-1">
            <span className="whitespace-nowrap font-medium">
              <NativePrice amount={offer.price} currency={offer.currency} />
            </span>
            <StockBadge
              status={offer.stockStatus as StockStatus | null}
              quantity={offer.stockQuantity}
            />
          </div>
        ) : (
          <span className="text-content-muted">—</span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-content-muted">
        {item.lastReadAt ? formatDateTime(item.lastReadAt) : "—"}
      </td>
      <td className="px-3 py-2">
        {item.isAcquired ? (
          <Badge label={t("wishlist.acquired")} tone="success" />
        ) : (
          <Badge
            label={item.isActive ? t("wishlist.list.active") : t("wishlist.inactive")}
            tone={item.isActive ? "success" : "neutral"}
          />
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          type="button"
          onClick={() => onEdit(item.id)}
          aria-label={`${t("wishlist.edit")}: ${title}`}
          className="mr-1 rounded border border-border px-2 py-1 text-xs hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {t("common.edit")}
        </button>
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          type="button"
          onClick={() => onDelete(item.id)}
          aria-label={`${t("wishlist.delete")}: ${title}`}
          className="rounded border border-danger-soft-border px-2 py-1 text-xs text-danger-fg hover:bg-danger-soft focus:outline-none focus:ring-2 focus:ring-danger"
        >
          {t("common.delete")}
        </button>
      </td>
    </RowItem>
  );
}
