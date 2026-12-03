import { useCanWrite } from "../hooks/useCanWrite";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useWishlist } from "../hooks/useWishlist";
import { useCollections } from "../hooks/useCollections";
import { WishlistCard } from "../components/wishlist/WishlistCard";
import { GoalCopies } from "../components/wishlist/GoalCopies";
import { WishlistFilters } from "../components/wishlist/WishlistFilters";
import { WishlistForm } from "../components/wishlist/WishlistForm";
import { WishlistListView } from "../components/wishlist/WishlistListView";
import { WishlistViewToggle } from "../components/wishlist/WishlistViewToggle";
import { useWishlistViewMode } from "../hooks/useWishlistViewMode";
import { matchesSearch, sortWishlist } from "../lib/wishlistList";
import type { SortDirection, WishlistSortKey } from "../lib/wishlistList";
import { CardGrid, CardGridSkeleton, CardItem } from "../components/motion";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Modal } from "../components/ui/Modal";
import { useAnnouncement } from "../hooks/useAnnouncement";
import type {
  WishlistItemCreate,
  WishlistItemUpdate,
  Urgency,
} from "../types/wishlist";
import { CARD_GRID } from "../lib/layout";

/** The list view must reach hundreds of items (the API default is 100). */
const LIST_LIMIT = 500;

/**
 * WishlistPage - Page component for viewing and managing wishlist items.
 *
 * Features:
 * - List of wishlist items with cards
 * - Filtering by priority, urgency, and status
 * - Create, edit, delete wishlist items
 */
export function WishlistPage() {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const announce = useAnnouncement();
  const navigate = useNavigate();

  // Filter state
  const [priority, setPriority] = useState<number | undefined>();
  const [urgency, setUrgency] = useState<Urgency | undefined>();
  const [isActive, setIsActive] = useState<boolean | undefined>();
  const [includeAcquired, setIncludeAcquired] = useState(false);
  const [collectionId, setCollectionId] = useState<string | undefined>();
  const { data: collections = [] } = useCollections();
  const [viewMode, setViewMode] = useWishlistViewMode();
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<WishlistSortKey>("priority");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<string | null>(null);

  const {
    data: allItems,
    isLoading,
    error,
    create,
    update,
    remove,
    acquireExisting,
  } = useWishlist({
    collectionId,
    priority,
    urgency,
    isActive,
    includeAcquired,
    limit: LIST_LIMIT,
  });

  const items = useMemo(() => {
    const found = (allItems ?? []).filter((i) => matchesSearch(i, search));
    return viewMode === "list" ? sortWishlist(found, sortKey, sortDirection) : found;
  }, [allItems, search, viewMode, sortKey, sortDirection]);

  const handleSort = (key: WishlistSortKey) => {
    if (key === sortKey) setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const handleCreate = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  const handleEdit = (id: string) => {
    setEditingItem(id);
    setIsFormOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm(t("wishlist.deleteConfirm"))) {
      try {
        await remove.mutateAsync(id);
        announce(t("wishlist.announceDeleted"));
      } catch {
        announce(t("wishlist.announceDeleteError"), "assertive");
      }
    }
  };

  const handleView = (id: string) => {
    navigate(`/wishlist/${id}`);
  };

  const handleFormSubmit = async (
    data: WishlistItemCreate | WishlistItemUpdate,
  ) => {
    try {
      if (editingItem) {
        await update.mutateAsync({
          id: editingItem,
          data: data as WishlistItemUpdate,
        });
      } else {
        await create.mutateAsync(data as WishlistItemCreate);
        announce(t("wishlist.announceCreated"));
      }
      setIsFormOpen(false);
      setEditingItem(null);
    } catch {
      announce(t("wishlist.announceCreateError"), "assertive");
    }
  };

  const handleClearFilters = () => {
    setPriority(undefined);
    setUrgency(undefined);
    setIsActive(undefined);
    setIncludeAcquired(false);
    setCollectionId(undefined);
    setSearch("");
  };

  const editingItemData = editingItem
    ? allItems?.find((i) => i.id === editingItem)
    : null;

  return (
    <main className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          {t("wishlist.title")}
        </h1>
        <div className="flex items-center gap-3">
          <WishlistViewToggle mode={viewMode} onChange={setViewMode} />
        {canWrite && (
        <button
          onClick={handleCreate}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {t("wishlist.create")}
        </button>
        )}
        </div>
      </header>

      <div>
        <label htmlFor="wishlist-search" className="block text-sm font-medium text-gray-700">
          {t("wishlist.search.label")}
        </label>
        <input
          id="wishlist-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("wishlist.search.placeholder")}
          className="mt-1 block w-full max-w-xl rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      <WishlistFilters
        priority={priority}
        urgency={urgency}
        isActive={isActive}
        includeAcquired={includeAcquired}
        collectionId={collectionId}
        collections={collections}
        onCollectionChange={setCollectionId}
        onPriorityChange={setPriority}
        onUrgencyChange={setUrgency}
        onIsActiveChange={setIsActive}
        onIncludeAcquiredChange={setIncludeAcquired}
        onClear={handleClearFilters}
      />

      {isLoading && <CardGridSkeleton />}

      {error && <ErrorMessage message={error.message} />}

      {allItems && items.length === 0 && (
        <p className="rounded-lg border border-gray-200 bg-white p-6 text-center text-gray-500">
          {t("wishlist.empty")}
        </p>
      )}

      {items.length > 0 && viewMode === "list" && (
        <section aria-label={t("wishlist.title")}>
          <p className="mb-2 text-sm text-content-muted" role="status">
            {t("wishlist.search.count", { count: items.length })}
          </p>
          <WishlistListView
            items={items}
            sortKey={sortKey}
            sortDirection={sortDirection}
            onSort={handleSort}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        </section>
      )}

      {items.length > 0 && viewMode === "cards" && (
        <section aria-label={t("wishlist.title")}>
          <ul
            role="list"
            className={`${CARD_GRID} list-none p-0`}
          >
            <CardGrid count={items.length}>
              {items.map((item, index) => (
                <CardItem
                  as="li"
                  key={item.id}
                  index={index}
                  count={items.length}
                >
                  <WishlistCard
                    item={item}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onView={handleView}
                    onAddOwnedCopy={(id, collectionItemId) =>
                      acquireExisting.mutate({ id, collectionItemId })
                    }
                    busy={acquireExisting.isPending}
                  />
                </CardItem>
              ))}
            </CardGrid>
          </ul>
        </section>
      )}

      <GoalCopies />

      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingItem ? t("wishlist.edit") : t("wishlist.create")}
      >
        <WishlistForm
          item={editingItemData}
          onSubmit={handleFormSubmit}
          onCancel={() => setIsFormOpen(false)}
          isLoading={create.isPending || update.isPending}
        />
      </Modal>
    </main>
  );
}
