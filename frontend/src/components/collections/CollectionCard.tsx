import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { Link } from "react-router-dom";
import type { Collection, CollectionType } from "../../types/collection";
import {
  CARD_ACTION,
  CARD_FOOTER,
  CARD_SHELL_OWNED,
} from "../../lib/layout";
import { CollectionCountChips } from "./CollectionCountChips";

interface CollectionCardProps {
  collection: Collection;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  /** Opens the sub-categories / catalogs editor (single_category only). */
  onManageSubCategories?: (id: string) => void;
}

const TYPE_KEYS: Record<CollectionType, string> = {
  single_category: "collections.singleCategory",
  multi_category: "collections.multiCategory",
  mixed: "collections.mixed",
};

export function CollectionCard({
  collection,
  onEdit,
  onDelete,
  onManageSubCategories,
}: CollectionCardProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const headingId = `collection-${collection.id}`;

  return (
    <article aria-labelledby={headingId} className={CARD_SHELL_OWNED}>
      <h3
        id={headingId}
        className="line-clamp-2 min-h-[3.5rem] break-words text-lg font-semibold leading-7 text-content"
      >
        <Link
          to={`/collections/${collection.id}`}
          className="text-accent-fg hover:underline"
        >
          {collection.name}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-content-muted">
        {t(TYPE_KEYS[collection.collectionType])}
      </p>
      <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-content-muted">
        {collection.description}
      </p>
      <div className="mt-2">
        <CollectionCountChips
          collectionId={collection.id}
          itemCount={collection.itemCount ?? 0}
          wishlistCount={collection.wishlistCount ?? 0}
        />
      </div>
      <div className={CARD_FOOTER}>
        <Link to={`/collections/${collection.id}`} className={CARD_ACTION.neutral}>
          {t("common.view")}
        </Link>
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          onClick={() => onEdit(collection.id)}
          aria-label={t("collections.editLabel", { name: collection.name })}
          className={CARD_ACTION.primary}
        >
          {t("common.edit")}
        </button>
        {onManageSubCategories && collection.collectionType === "single_category" && (
          <button
            onClick={() => onManageSubCategories(collection.id)}
            aria-label={t("collections.manageSubCategoriesLabel", { name: collection.name })}
            className={CARD_ACTION.neutral}
          >
            {t("collections.manageSubCategories")}
          </button>
        )}
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          onClick={() => onDelete(collection.id)}
          aria-label={t("collections.deleteLabel", { name: collection.name })}
          className={CARD_ACTION.danger}
        >
          {t("common.delete")}
        </button>
      </div>
    </article>
  );
}
