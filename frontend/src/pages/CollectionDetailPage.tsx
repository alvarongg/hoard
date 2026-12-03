import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useCollection } from "../hooks/useCollection";
import { useCollectionItems } from "../hooks/useCollectionItems";
import { CollectionCatalogsSection } from "../components/collector/CollectionCatalogsSection";
import { MyItemsSearch } from "../components/search/MyItemsSearch";
import { WishlistInCollection } from "../components/collections/WishlistInCollection";
import { ManageSubCategoriesButton } from "../components/collections/ManageSubCategoriesButton";
import { AddItemDialog } from "../components/items/AddItemDialog";
import { TransactionList } from "../components/transactions/TransactionList";
import { TransactionForm } from "../components/transactions/TransactionForm";
import { InvestmentSummary } from "../components/transactions/InvestmentSummary";
import { useTransactions, useItemInvestment } from "../hooks/useTransactions";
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
            className="text-sm text-accent-fg hover:underline"
            aria-label={t("navigation.collections")}
          >
            ← {t("navigation.collections")}
          </button>
          <h1 className="mt-1 text-2xl font-bold text-content">
            {collection.data.name}
          </h1>
          {collection.data.description && (
            <p className="mt-1 text-content-muted">
              {collection.data.description}
            </p>
          )}
        </div>
        <nav aria-label={t("gaps.views")} className="flex flex-wrap items-center gap-3">
          <Link to={`/collections/${id}/gaps`} className="text-sm text-accent-fg underline">
            {t("gaps.title")}
          </Link>
          <Link to={`/collections/${id}/shelf`} className="text-sm text-accent-fg underline">
            {t("shelf.title")}
          </Link>
        </nav>
        <ManageSubCategoriesButton collection={collection.data} />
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

      <div className="mt-6">
        <h2 className="text-lg font-semibold text-content">{t("collections.items")}</h2>
        <div className="mt-3">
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
            <TransactionsSection collectionItemId={selectedItemId} />
          )}
        </section>
      )}

      <AddItemDialog
        collectionId={id!}
        isOpen={showAddItemModal}
        onClose={() => setShowAddItemModal(false)}
      />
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
        <div className="mt-3 rounded-lg border border-border p-4">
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
