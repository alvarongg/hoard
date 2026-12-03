import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useWishlistItem } from "../hooks/useWishlist";
import { useAcquireAndAdd } from "../hooks/useCollectorWorkflow";
import { useSightings } from "../hooks/useSightings";
import type { AddToCollectionResult } from "../components/collector/AddToCollectionForm";
import { PriceAggregatesPanel } from "../components/wishlist/PriceAggregatesPanel";
import { PriceWatchPanel } from "../components/priceWatch/PriceWatchPanel";
import { PriceChartingUrlEditor } from "../components/priceHistory/PriceChartingUrlEditor";
import { GlobalPriceCard } from "../components/priceHistory/GlobalPriceCard";
import { ItemCover } from "../components/ui/ItemCover";
import { ItemOriginChips } from "../components/items/ItemOriginChips";
import { SightingList } from "../components/wishlist/SightingList";
import { SightingForm } from "../components/wishlist/SightingForm";
import { WishlistCollectionChips } from "../components/wishlist/WishlistCollectionChips";
import { GotItDialog } from "../components/wishlist/GotItDialog";
import { WishlistForm } from "../components/wishlist/WishlistForm";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { Modal } from "../components/ui/Modal";
import { Badge } from "../components/ui/Badge";
import { PriorityBadge } from "../components/wishlist/PriorityBadge";
import { UrgencyBadge } from "../components/wishlist/UrgencyBadge";
import type {
  Sighting,
  SightingCreate,
  SightingUpdate,
  WishlistItemCreate,
  WishlistItemUpdate,
} from "../types/wishlist";

/**
 * WishlistDetailPage - Page component for viewing a single wishlist item with sightings.
 *
 * Features:
 * - Price aggregates panel
 * - List of sightings sorted by date
 * - Create, edit, delete sightings
 * - Edit the search (WishlistForm) without leaving the item
 * - "Ya lo conseguí" dialog (add to collection / link existing / only mark) and reopen
 */
export function WishlistDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const [isSightingFormOpen, setIsSightingFormOpen] = useState(false);
  const [editingSighting, setEditingSighting] = useState<Sighting | null>(null);
  const [isGotItOpen, setIsGotItOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const acquireAndAdd = useAcquireAndAdd(id ?? "");

  const {
    data: item,
    isLoading: isItemLoading,
    error: itemError,
    acquire,
    update,
    acquireExisting,
    reopen,
  } = useWishlistItem(id);

  const {
    data: sightings,
    isLoading: isSightingsLoading,
    error: sightingsError,
    create: createSighting,
    update: updateSighting,
    remove: removeSighting,
  } = useSightings(id);

  const handleCreateSighting = () => {
    setEditingSighting(null);
    setIsSightingFormOpen(true);
  };

  const handleEditSighting = (sighting: Sighting) => {
    setEditingSighting(sighting);
    setIsSightingFormOpen(true);
  };

  const handleDeleteSighting = async (sightingId: string) => {
    if (window.confirm(t("wishlist.sightings.deleteConfirm"))) {
      await removeSighting.mutateAsync({ sightingId, wishlistItemId: id! });
    }
  };

  const handleSightingSubmit = async (data: SightingCreate | SightingUpdate) => {
    if (editingSighting) {
      await updateSighting.mutateAsync({
        sightingId: editingSighting.id,
        wishlistItemId: id!,
        data: data as SightingUpdate,
      });
    } else {
      await createSighting.mutateAsync({
        wishlistItemId: id!,
        data: data as Omit<SightingCreate, "wishlistItemId">,
      });
    }
    setIsSightingFormOpen(false);
    setEditingSighting(null);
  };

  const closeGotIt = () => {
    setIsGotItOpen(false);
    setActionError(null);
  };
  const finishGotIt = {
    onSuccess: closeGotIt,
    onError: (error: Error) => setActionError(error.message),
  };

  const handleGotIt = (result: AddToCollectionResult) => {
    acquireAndAdd.mutate(
      {
        collectionItem: result.data,
        removeFromWishlist: result.removeFromWishlist,
        collectionId: result.collectionId,
      },
      finishGotIt,
    );
  };

  const handleLinkExisting = (collectionItemId: string) =>
    acquireExisting.mutate({ id: id!, collectionItemId }, finishGotIt);

  const handleMarkOnly = () => acquire.mutate({ id: id!, data: {} }, finishGotIt);

  const handleReopen = () => {
    if (window.confirm(t("wishlist.reopen.confirm"))) reopen.mutate(id!);
  };

  const handleEditSubmit = async (data: WishlistItemCreate | WishlistItemUpdate) => {
    try {
      await update.mutateAsync({ id: id!, data: data as WishlistItemUpdate });
      setIsEditOpen(false);
    } catch {
      /* the error is shown in the dialog (update.error) */
    }
  };

  const formatPrice = (price: number | null, currency: string) => {
    if (price === null) return null;
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(price);
  };

  const isLoading = isItemLoading || isSightingsLoading;
  const error = itemError || sightingsError;

  if (isLoading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error.message} />;
  if (!item) return <ErrorMessage message={t("errors.wishlist.notFound")} />;

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div className="flex items-center gap-2">
        <Link
          to="/wishlist"
          className="inline-flex min-h-11 items-center text-base text-blue-600 hover:underline sm:text-sm"
        >
          {t("wishlist.backToList")}
        </Link>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
          <ItemCover
            src={item.catalogCoverImageUrl}
            fallbackSrc={item.catalogCoverFallbackUrl}
            title={item.catalogTitle ?? ""}
            size="lg"
            className="mx-auto sm:mx-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="break-words text-xl font-bold text-gray-900 sm:text-2xl">
                {item.catalogTitle ?? t("wishlist.itemTitle", { id: item.id.slice(0, 8) })}
              </h1>
              {item.isAcquired && (
                <Badge label={t("wishlist.acquired")} tone="success" />
              )}
            </div>

            <ItemOriginChips origin={item.origin} className="mt-2" />

            <div className="mt-2 flex flex-wrap gap-2">
              <PriorityBadge priority={item.priority} />
              <UrgencyBadge urgency={item.urgency} />
              {!item.isActive && (
                <Badge label={t("wishlist.inactive")} tone="neutral" />
              )}
            </div>
            <WishlistCollectionChips collections={item.collections} />
          </div>

          <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-gray-200 bg-white p-2 sm:static sm:z-auto sm:flex-wrap sm:justify-end sm:border-0 sm:bg-transparent sm:p-0" role="group" aria-label={t("wishlist.detail.actions")}>
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className="min-h-11 flex-1 rounded-md border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:flex-none sm:text-sm"
            >
              {t("wishlist.detail.editSearch")}
            </button>
            {!item.isAcquired && (
              <button
                type="button"
                onClick={() => setIsGotItOpen(true)}
                className="min-h-11 flex-1 rounded-md bg-green-600 px-4 py-2 text-base font-medium sm:flex-none sm:text-sm text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
              >
                {t("collector.wishlist.gotIt")}
              </button>
            )}
            {item.isAcquired && (
              <button
                type="button"
                onClick={handleReopen}
                disabled={reopen.isPending}
                className="min-h-11 flex-1 rounded-md border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 sm:flex-none sm:text-sm"
              >
                {t("wishlist.reopen.button")}
              </button>
            )}
          </div>
        </div>

        {item.isAcquired && (
          <p role="status" className="mt-4 rounded border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            {item.acquiredCollectionItemId ? (
              <>
                {t("wishlist.acquiredNotice.linked", { date: item.acquiredDate ?? "" })}{" "}
                <Link
                  className="font-medium underline"
                  to={`/collections/${item.collectionId}/items/${item.acquiredCollectionItemId}`}
                >
                  {t("wishlist.acquiredNotice.viewItem")}
                </Link>
              </>
            ) : (
              t("wishlist.acquiredNotice.unlinked", { date: item.acquiredDate ?? "" })
            )}
          </p>
        )}
        {reopen.isError && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {reopen.error.message}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-gray-100 pt-4">
          <h2 className="text-base font-semibold text-gray-900">{t("wishlist.detail.searchBlock")}</h2>
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            className="min-h-11 rounded-md px-2 py-1 text-base font-medium text-blue-600 hover:underline sm:min-h-0 sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {t("wishlist.detail.editSearch")}
          </button>
        </div>

        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {item.maxPrice !== null && (
            <div>
              <dt className="text-sm font-medium text-gray-500">{t("wishlist.budget")}</dt>
              <dd className="mt-1 text-lg font-semibold text-gray-900">
                {formatPrice(item.maxPrice, item.currency)}
              </dd>
            </div>
          )}

          {item.desiredCondition && (
            <div>
              <dt className="text-sm font-medium text-gray-500">{t("wishlist.condition")}</dt>
              <dd className="mt-1 text-lg text-gray-900">{item.desiredCondition}</dd>
            </div>
          )}

          <div>
            <dt className="text-sm font-medium text-gray-500">{t("wishlist.completeness")}</dt>
            <dd className="mt-1 text-lg text-gray-900">
              {item.mustBeComplete ? t("wishlist.mustBeComplete") : t("wishlist.anyCompleteness")}
            </dd>
          </div>
        </dl>

        {item.notes && (
          <dl className="mt-4">
            <dt className="text-sm font-medium text-gray-500">{t("wishlist.notes")}</dt>
            <dd className="mt-1 text-gray-900">{item.notes}</dd>
          </dl>
        )}

        {item.searchNotes && (
          <dl className="mt-4">
            <dt className="text-sm font-medium text-gray-500">{t("wishlist.searchNotes")}</dt>
            <dd className="mt-1 text-gray-900">{item.searchNotes}</dd>
          </dl>
        )}
      </div>

      <PriceAggregatesPanel aggregates={item.priceAggregates} currency={item.currency} />

      <GlobalPriceCard catalogItemId={item.catalogItemId} />

      <PriceChartingUrlEditor kind="wishlist" targetId={item.id} />

      <PriceWatchPanel wishlistItemId={item.id} />

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">{t("wishlist.sightings.title")}</h2>
          <button
            onClick={handleCreateSighting}
            className="min-h-11 rounded-md bg-blue-600 px-4 py-2 text-base font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:text-sm"
          >
            {t("wishlist.sightings.create")}
          </button>
        </div>

        {sightings && (
          <SightingList
            sightings={sightings}
            onEdit={handleEditSighting}
            onDelete={handleDeleteSighting}
          />
        )}
      </section>

      <Modal
        isOpen={isSightingFormOpen}
        onClose={() => setIsSightingFormOpen(false)}
        title={editingSighting ? t("wishlist.sightings.edit") : t("wishlist.sightings.create")}
      >
        <SightingForm
          sighting={editingSighting}
          onSubmit={handleSightingSubmit}
          onCancel={() => setIsSightingFormOpen(false)}
          isLoading={createSighting.isPending || updateSighting.isPending}
        />
      </Modal>

      <GotItDialog
        item={item}
        isOpen={isGotItOpen}
        onClose={closeGotIt}
        onAddNow={handleGotIt}
        onLinkExisting={handleLinkExisting}
        onMarkOnly={handleMarkOnly}
        isLoading={acquireAndAdd.isPending || acquireExisting.isPending || acquire.isPending}
        errorMessage={actionError}
      />

      <Modal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} title={t("wishlist.detail.editSearch")} wide>
        {isEditOpen && (
        <div className="space-y-4">
          {update.isError && (
            <p role="alert" className="text-sm text-danger">
              {update.error.message}
            </p>
          )}
          <WishlistForm
            key={item.updatedAt}
            item={item}
            onSubmit={(data) => void handleEditSubmit(data)}
            onCancel={() => setIsEditOpen(false)}
            isLoading={update.isPending}
          />
          <PriceChartingUrlEditor kind="wishlist" targetId={item.id} />
        </div>
        )}
      </Modal>
    </div>
  );
}
