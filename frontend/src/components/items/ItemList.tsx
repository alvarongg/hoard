import { useTranslation } from "react-i18next";
import { groupCopies } from "../../lib/copyGroups";
import type { CatalogItem, CollectionItem } from "../../types/item";
import { ItemCard } from "./ItemCard";
import { ItemCopiesGroup } from "./ItemCopiesGroup";
import { CardGrid, CardGridSkeleton, CardItem } from "../motion";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";

interface ItemListProps {
  items: CollectionItem[];
  isLoading: boolean;
  error: Error | null;
  /** Catalog items used to resolve titles for each collection item. */
  catalogItems?: CatalogItem[];
  onEdit?: (id: string) => void;
  collectionId?: string;
}

export function ItemList({
  items,
  isLoading,
  error,
  catalogItems = [],
  onEdit,
  collectionId,
}: ItemListProps) {
  const { t } = useTranslation();
  const byId = new Map(catalogItems.map((c) => [c.id, c]));

  if (isLoading) {
    return (
      <CardGridSkeleton
        cards={8}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      />
    );
  }

  if (error) {
    return <ErrorMessage message={t("errors.loadFailed")} />;
  }

  if (items.length === 0) {
    return <EmptyState title={t("items.empty")} />;
  }

  const groups = groupCopies(items);

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
      <CardGrid count={groups.length}>
        {groups.map((group, index) => {
          const catalogTitle = byId.get(group.catalogItemId)?.title;
          if (group.items.length > 1) {
            return (
              <CardItem
                key={group.catalogItemId}
                index={index}
                count={groups.length}
              >
                <ItemCopiesGroup
                  items={group.items}
                  catalogTitle={catalogTitle}
                  collectionId={collectionId}
                  onEdit={onEdit}
                />
              </CardItem>
            );
          }
          const [item] = group.items;
          if (!item) return null;
          return (
            <CardItem key={item.id} index={index} count={groups.length}>
              <ItemCard
                item={item}
                catalogTitle={catalogTitle}
                onEdit={onEdit}
                collectionId={collectionId}
              />
            </CardItem>
          );
        })}
      </CardGrid>
    </div>
  );
}
