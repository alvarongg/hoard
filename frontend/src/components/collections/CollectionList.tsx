import { useTranslation } from "react-i18next";
import type { Collection } from "../../types/collection";
import { CollectionCard } from "./CollectionCard";
import { CardGrid, CardGridSkeleton, CardItem } from "../motion";
import { CARD_GRID } from "../../lib/layout";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";

interface CollectionListProps {
  collections: Collection[];
  isLoading: boolean;
  error: Error | null;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onManageSubCategories?: (id: string) => void;
}

export function CollectionList({
  collections,
  isLoading,
  error,
  onEdit,
  onDelete,
  onManageSubCategories,
}: CollectionListProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return <CardGridSkeleton />;
  }

  if (error) {
    return <ErrorMessage message={t("errors.loadFailed")} />;
  }

  if (collections.length === 0) {
    return <EmptyState title={t("collections.empty")} description={t("collections.emptyHint")} />;
  }

  return (
    <div className={CARD_GRID}>
      <CardGrid count={collections.length}>
        {collections.map((collection, index) => (
          <CardItem
            key={collection.id}
            index={index}
            count={collections.length}
          >
            <CollectionCard
              collection={collection}
              onEdit={onEdit}
              onDelete={onDelete}
              onManageSubCategories={onManageSubCategories}
            />
          </CardItem>
        ))}
      </CardGrid>
    </div>
  );
}
