import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useCollection } from "../hooks/useCollection";
import { useCollectionItems } from "../hooks/useCollectionItems";
import { useCollectionCatalogItems } from "../hooks/useCollectionCatalogItems";
import { ItemList } from "../components/items/ItemList";
import { CollectionCatalogsSection } from "../components/collector/CollectionCatalogsSection";
import { MyItemsSearch } from "../components/search/MyItemsSearch";
import { AddItemDialog } from "../components/items/AddItemDialog";
import { CollectionItemEditForm } from "../components/items/CollectionItemEditForm";
import { TransactionList } from "../components/transactions/TransactionList";
import { TransactionForm } from "../components/transactions/TransactionForm";
import { InvestmentSummary } from "../components/transactions/InvestmentSummary";
import { useTransactions, useItemInvestment } from "../hooks/useTransactions";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import type { CollectionItemFilters } from "../services/collectionItemsApi";

export function CollectionDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const collection = useCollection(id ?? "");
  const [filters, setFilters] = useState<CollectionItemFilters>({});
  const items = useCollectionItems(id ?? "", filters);
  const { items: catalogItemsList } = useCollectionCatalogItems(id);
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editItemId, setEditItemId] = useState<string | null>(null);

  if (collection.isLoading) {
    return (
      <main>
        <LoadingSpinner />
      </main>
    );
  }

  if (collection.error) {
    return (
      <main>
        <ErrorMessage
          message={t("errors.loadFailed")}
          onRetry={() => collection.refetch()}
        />
      </main>
    );
  }

  if (!collection.data) {
    return (
      <main>
        <ErrorMessage message={t("errors.notFound")} />
      </main>
    );
  }

  return (
    <main>
      <div className="flex items-center justify-between">
        <div>
          <button
            onClick={() => navigate("/collections")}
            className="text-sm text-blue-600 hover:underline"
            aria-label={t("navigation.collections")}
          >
            ← {t("navigation.collections")}
          </button>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">
            {collection.data.name}
          </h1>
          {collection.data.description && (
            <p className="mt-1 text-gray-600">
              {collection.data.description}
            </p>
          )}
        </div>
        <nav aria-label={t("gaps.views")} className="flex flex-wrap items-center gap-3">
          <Link to={`/collections/${id}/gaps`} className="text-sm text-accent underline">
            {t("gaps.title")}
          </Link>
          <Link to={`/collections/${id}/shelf`} className="text-sm text-accent underline">
            {t("shelf.title")}
          </Link>
        </nav>
        <Button
          onClick={() => setShowAddItemModal(true)}
          aria-label={t("items.add")}
        >
          {t("items.add")}
        </Button>
      </div>

      <section aria-label={t("collector.collectionCatalogs.title")} className="mt-6">
        <CollectionCatalogsSection collectionId={id!} />
      </section>

      <details
        className="mt-6 rounded-lg border border-border p-3"
        onToggle={(e) => setSearchOpen(e.currentTarget.open)}
      >
        <summary className="cursor-pointer text-base font-semibold">
          {t("mySearch.inCollection")}
        </summary>
        {searchOpen && (
          <div className="mt-4">
            <MyItemsSearch collectionId={id} />
          </div>
        )}
      </details>

      <section aria-label={t("collections.items")} className="mt-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t("collections.items")}
        </h2>
        <fieldset className="mt-2 flex flex-wrap items-center gap-4 text-sm">
          <legend className="sr-only">{t("parts.filters.title")}</legend>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={filters.toComplete === true}
              onChange={(e) => setFilters((f) => ({ ...f, toComplete: e.target.checked ? true : undefined }))}
            />
            {t("parts.incomplete")}
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={filters.toImprove === true}
              onChange={(e) => setFilters((f) => ({ ...f, toImprove: e.target.checked ? true : undefined }))}
            />
            {t("parts.toImprove")}
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={filters.fromWishlist === true}
              onChange={(e) => setFilters((f) => ({ ...f, fromWishlist: e.target.checked ? true : undefined }))}
            />
            {t("parts.fromWishlist")}
          </label>
          <label className="flex items-center gap-1">
            {t("parts.authenticity.label")}
            <select
              value={filters.authenticity ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, authenticity: e.target.value || undefined }))}
              className="rounded-md border border-gray-300 px-2 py-1"
            >
              <option value="">{t("parts.filters.any")}</option>
              <option value="original">{t("parts.authenticity.original")}</option>
              <option value="repro">{t("parts.authenticity.repro")}</option>
              <option value="bootleg">{t("parts.authenticity.bootleg")}</option>
            </select>
          </label>
        </fieldset>
        <div className="mt-3">
          <ItemList
            collectionId={id}
            items={items.data ?? []}
            isLoading={items.isLoading}
            error={items.error}
            catalogItems={catalogItemsList}
            onEdit={(itemId) => setEditItemId(itemId)}
          />
        </div>
      </section>

      {(items.data?.length ?? 0) > 0 && (
        <section aria-label={t("transactions.title")} className="mt-8">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("transactions.title")}
          </h2>
          <label className="mt-2 block text-sm">
            <span className="mr-2 text-gray-700 dark:text-gray-300">
              {t("items.title")}
            </span>
            <select
              className="rounded-md border border-gray-300 px-2 py-1 text-sm"
              value={selectedItemId ?? ""}
              onChange={(e) => setSelectedItemId(e.target.value || null)}
            >
              <option value="">—</option>
              {items.data?.map((it) => (
                <option key={it.id} value={it.id}>
                  {`${it.condition} · ${it.id.slice(0, 8)}`}
                </option>
              ))}
            </select>
          </label>
          {selectedItemId && (
            <TransactionsSection collectionItemId={selectedItemId} />
          )}
        </section>
      )}

      <AddItemDialog
        collectionId={id!}
        isOpen={showAddItemModal}
        onClose={() => setShowAddItemModal(false)}
      />

      {editItemId && (
        <Modal
          isOpen={Boolean(editItemId)}
          onClose={() => setEditItemId(null)}
          title={t("items.edit")}
        >
          {(() => {
            const editing = (items.data ?? []).find(
              (i) => i.id === editItemId,
            );
            if (!editing) return null;
            return (
              <CollectionItemEditForm
                item={editing}
                isLoading={items.updateItem.isPending}
                onSubmit={(data) =>
                  items.updateItem.mutate(
                    { id: editItemId, data },
                    { onSuccess: () => setEditItemId(null) },
                  )
                }
                onCancel={() => setEditItemId(null)}
              />
            );
          })()}
        </Modal>
      )}
    </main>
  );
}

interface TransactionsSectionProps {
  collectionItemId: string;
}

function TransactionsSection({ collectionItemId }: TransactionsSectionProps) {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch, create, remove } =
    useTransactions(collectionItemId);
  const investment = useItemInvestment(collectionItemId);
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <Button onClick={() => setShowForm((s) => !s)}>
          {t("transactions.add")}
        </Button>
      </div>

      {showForm && (
        <div className="mt-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
          <TransactionForm
            isLoading={create.isPending}
            onCancel={() => setShowForm(false)}
            onSubmit={(payload) =>
              create.mutate(payload, { onSuccess: () => setShowForm(false) })
            }
          />
        </div>
      )}

      {investment.data && (
        <div className="mt-4">
          <InvestmentSummary investment={investment.data} />
        </div>
      )}

      <div className="mt-4">
        {isLoading && <LoadingSpinner />}
        {error && (
          <ErrorMessage
            message={t("errors.loadFailed")}
            onRetry={() => refetch()}
          />
        )}
        {!isLoading && !error && (
          <TransactionList
            transactions={data ?? []}
            onDelete={(id) => remove.mutate(id)}
          />
        )}
      </div>
    </div>
  );
}
