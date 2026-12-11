import { useState } from "react";
import { MobileFiltersPanel } from "../components/ui/MobileFiltersPanel";
import { useTranslation } from "react-i18next";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useCollection } from "../hooks/useCollection";
import { useCollectionItems } from "../hooks/useCollectionItems";
import { CollectionCatalogsSection } from "../components/collector/CollectionCatalogsSection";
import { MyItemsSearch } from "../components/search/MyItemsSearch";
import { MoreActionsMenu } from "../components/ui/MoreActionsMenu";
import { WishlistInCollection } from "../components/collections/WishlistInCollection";
import { ManageSubCategoriesButton } from "../components/collections/ManageSubCategoriesButton";
import { ItemTransactionsSection } from "../components/transactions/ItemTransactionsSection";
import { AddItemDialog } from "../components/items/AddItemDialog";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Button } from "../components/ui/Button";
import { SelectControl } from "../components/ui/Select";

export function CollectionDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const collection = useCollection(id ?? "");
  const items = useCollectionItems(id ?? "");
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  if (collection.isLoading) {
    return (
      <div>
        <LoadingSpinner />
      </div>
    );
  }

  if (collection.error) {
    return (
      <div>
        <ErrorMessage
          message={t("errors.loadFailed")}
          onRetry={() => collection.refetch()}
        />
      </div>
    );
  }

  if (!collection.data) {
    return (
      <div>
        <ErrorMessage message={t("errors.notFound")} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <button
            onClick={() => navigate("/collections")}
            className="text-sm text-accent-fg hover:underline"
            aria-label={t("navigation.collections")}
          >
            ← {t("navigation.collections")}
          </button>
          <h1 className="mt-1 break-words text-xl font-bold text-content sm:text-2xl">
            {collection.data.name}
          </h1>
          {collection.data.description && (
            <p className="mt-1 text-content-muted">
              {collection.data.description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <MoreActionsMenu>
        <nav aria-label={t("gaps.views")} className="flex flex-wrap items-center gap-3">
          <Link to={`/collections/${id}/gaps`} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-accent-fg underline sm:min-h-0 sm:min-w-0">
            {t("gaps.title")}
          </Link>
          <Link to={`/collections/${id}/shelf`} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-accent-fg underline sm:min-h-0 sm:min-w-0">
            {t("shelf.title")}
          </Link>
        </nav>
        <ManageSubCategoriesButton collection={collection.data} />
        </MoreActionsMenu>
        <Button requiresWrite
          onClick={() => setShowAddItemModal(true)}
          aria-label={t("items.add")}
        >
          {t("items.add")}
        </Button>
        </div>
      </div>

      <section aria-label={t("collector.collectionCatalogs.title")} className="mt-6 max-sm:mt-3">
        <MobileFiltersPanel count={0} label={t("collector.collectionCatalogs.title")}>
          <CollectionCatalogsSection collectionId={id!} />
        </MobileFiltersPanel>
      </section>

      <div className="mt-6 max-sm:mt-3">
        <h2 className="text-lg font-semibold text-content max-sm:sr-only">{t("collections.items")}</h2>
        <div className="mt-3 max-sm:mt-0">
          <MyItemsSearch
            collectionId={id}
            renderExtra={(q) => <WishlistInCollection collectionId={id!} query={q} />}
          />
        </div>
      </div>

      {(items.data?.length ?? 0) > 0 && (
        <section aria-label={t("transactions.title")} className="mt-8">
          <h2 className="text-lg font-semibold text-content">
            {t("transactions.title")}
          </h2>
          <label className="mt-2 block text-sm">
            <span className="mr-2 text-content">
              {t("items.title")}
            </span>
            <SelectControl
              className="rounded-md border border-border-strong px-2 py-1 text-sm"
              value={selectedItemId ?? ""}
              onChange={(e) => setSelectedItemId(e.target.value || null)}
            >
              <option value="">—</option>
              {items.data?.map((it) => (
                <option key={it.id} value={it.id}>
                  {`${it.condition} · ${it.id.slice(0, 8)}`}
                </option>
              ))}
            </SelectControl>
          </label>
          {selectedItemId && (
            <ItemTransactionsSection collectionItemId={selectedItemId} />
          )}
        </section>
      )}

      <AddItemDialog
        collectionId={id!}
        isOpen={showAddItemModal}
        onClose={() => setShowAddItemModal(false)}
      />
    </div>
  );
}
