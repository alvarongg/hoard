import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useWishlist } from "../hooks/useWishlist";
import { useCollections } from "../hooks/useCollections";
import { WishlistCard } from "../components/wishlist/WishlistCard";
import { GoalCopies } from "../components/wishlist/GoalCopies";
import { WishlistFilters } from "../components/wishlist/WishlistFilters";
import { WishlistForm } from "../components/wishlist/WishlistForm";
import { CardGrid, CardGridSkeleton, CardItem } from "../components/motion";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Modal } from "../components/ui/Modal";
import { useAnnouncement } from "../hooks/useAnnouncement";
import type {
  WishlistItemCreate,
  WishlistItemUpdate,
  Urgency,
} from "../types/wishlist";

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
  const announce = useAnnouncement();
  const navigate = useNavigate();

  // Filter state
  const [priority, setPriority] = useState<number | undefined>();
  const [urgency, setUrgency] = useState<Urgency | undefined>();
  const [isActive, setIsActive] = useState<boolean | undefined>();
  const [includeAcquired, setIncludeAcquired] = useState(false);
  const [collectionId, setCollectionId] = useState<string | undefined>();
  const { data: collections = [] } = useCollections();

  // Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<string | null>(null);

  const {
    data: items,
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
  });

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
  };

  const editingItemData = editingItem
    ? items?.find((i) => i.id === editingItem)
    : null;

  return (
    <main className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">
          {t("wishlist.title")}
        </h1>
        <button
          onClick={handleCreate}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {t("wishlist.create")}
        </button>
      </header>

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

      {items && items.length === 0 && (
        <p className="rounded-lg border border-gray-200 bg-white p-6 text-center text-gray-500">
          {t("wishlist.empty")}
        </p>
      )}

      {items && items.length > 0 && (
        <section aria-label={t("wishlist.title")}>
          <ul
            role="list"
            className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3"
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
