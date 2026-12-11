import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { useCatalog } from "../hooks/useCatalog";
import { useCatalogItem } from "../hooks/useCatalogItem";
import { useAuth } from "../hooks/useAuth";
import { Breadcrumb } from "../components/catalog/Breadcrumb";
import { UnassignedImages } from "../components/catalog/UnassignedImages";
import { PhotoEditor } from "../components/catalog/PhotoEditor";
import { PhotoGallery } from "../components/catalog/PhotoGallery";
import { VariantsOverview } from "../components/catalog/VariantsOverview";
import { PriceHistorySection } from "../components/priceHistory/PriceHistorySection";
import { useCollections } from "../hooks/useCollections";
import { useOwnership } from "../hooks/useCollectorWorkflow";
import { GlobalPriceCard } from "../components/priceHistory/GlobalPriceCard";
import { PriceChartingUrlEditor } from "../components/priceHistory/PriceChartingUrlEditor";
import { ItemSources } from "../components/catalog/ItemSources";
import { CatalogItemPartsEditor } from "../components/catalog/CatalogItemPartsEditor";
import { useUpdateCatalogItem } from "../hooks/useUpdateCatalogItem";
import { useWishlist } from "../hooks/useWishlist";
import { collectionItemsApi } from "../services/collectionItemsApi";
import { AddToCollectionForm } from "../components/collector/AddToCollectionForm";
import type { AddToCollectionResult } from "../components/collector/AddToCollectionForm";
import { CatalogItemEditForm } from "../components/catalog/CatalogItemEditForm";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { MutationError } from "../components/ui/MutationError";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { Modal } from "../components/ui/Modal";
import { Select } from "../components/ui/Select";
import { describeApiError } from "../lib/apiErrors";

export function CatalogItemDetailPage() {
  const { t } = useTranslation();
  const { itemId } = useParams<{ catalogId: string; itemId: string }>();
  const { data: item, isLoading, isError } = useCatalogItem(itemId);
  const catalog = useCatalog(item?.catalogId ?? "");
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user === null; // user null: isolated render
  // List URL (with its search, filters and page) we came from, if any.
  const from = (location.state as { from?: string } | null)?.from;
  const listUrl = from ?? (item ? `/catalogs/${item.catalogId}` : "/catalogs");
  const { data: ownership } = useOwnership(itemId);
  const { data: collections = [] } = useCollections();
  const wishlist = useWishlist();

  const [showAdd, setShowAdd] = useState(false);
  const [showWishlist, setShowWishlist] = useState(false);
  const [searchParams] = useSearchParams();
  const focusField = searchParams.get("focus") ?? undefined;
  const [showEdit, setShowEdit] = useState(Boolean(focusField));
  const updateItem = useUpdateCatalogItem(itemId as string);
  const [wishlistCollection, setWishlistCollection] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  if (isLoading) return <LoadingSpinner />;
  if (isError || !item) return <ErrorMessage message={t("common.error")} />;

  const hasPhoto = Boolean(
    item.coverImageUrl || item.coverLocalUrl || (item.images ?? []).length > 0,
  );

  const handleAdd = async (result: AddToCollectionResult) => {
    setAddError(null);
    try {
      const created = await collectionItemsApi.add(
        result.collectionId,
        result.data,
      );
      if (result.maintenance) {
        await collectorCreateMaintenance(created.id, result.maintenance);
      }
      setShowAdd(false);
    } catch (err) {
      setAddError(describeApiError(err, t, t("collector.addToCollection.error")));
    }
  };

  const collectorCreateMaintenance = async (
    collectionItemId: string,
    maintenance: { maintenanceType: string; dueDate: string },
  ) => {
    const { collectorWorkflowApi } = await import(
      "../services/collectorWorkflowApi"
    );
    await collectorWorkflowApi.createMaintenance(collectionItemId, maintenance);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" type="button" onClick={() => navigate(listUrl)}>
          ← {t("catalogUx.backToResults")}
        </Button>
        <Breadcrumb
          items={[
            { label: t("navigation.catalogs"), to: "/catalogs" },
            { label: catalog.data?.name ?? "…", to: `/catalogs/${item.catalogId}` },
            { label: item.title },
          ]}
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(14rem,18rem)_minmax(0,1fr)]">
        <PhotoGallery
          images={item.images ?? []}
          coverUrl={item.coverImageUrl}
          coverLocalUrl={item.coverLocalUrl}
          title={item.title}
        />
        <div className="flex min-w-0 flex-col gap-3">
        <h1 className="text-2xl font-bold">{item.title}</h1>
        {item.subtitle && <p className="text-content-muted">{item.subtitle}</p>}
        <div className="mt-1 flex flex-wrap gap-2 text-sm">
          {item.region && <Badge label={item.region} tone="neutral" />}
          {item.manufacturer && (
            <Badge label={item.manufacturer} tone="neutral" />
          )}
          {item.publisher && <Badge label={item.publisher} tone="neutral" />}
          {item.releaseYear && <Badge label={String(item.releaseYear)} tone="neutral" />}
          {item.country && <Badge label={item.country} tone="neutral" />}
          {Array.isArray(item.customFields?.editedFields) &&
            (item.customFields.editedFields as string[]).length > 0 && (
              <Badge label={t("catalogUx.edited")} tone="warning" />
            )}
        </div>
        {item.variation && (
          <p className="text-sm">
            <span className="font-medium">{t("catalogItemEdit.variation")}:</span>{" "}
            {item.variation}
            {item.variationDetails ? ` — ${item.variationDetails}` : ""}
          </p>
        )}

        {item.description && <p className="mt-2">{item.description}</p>}
        {!hasPhoto && isAdmin && (
          <p className="text-sm text-warning-fg" data-testid="no-photo-hint">
            {t("sources.noPhotoHint")}{" "}
            <a href="#photo-editor" className="underline">
              {t("sources.noPhotoAction")}
            </a>
          </p>
        )}

        {ownership?.owned ? (
          <Card>
            <p className="font-medium text-success-fg">
              {t("collector.ownership.owned", { count: ownership.count })}
            </p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {ownership.entries.map((e) => (
                <li key={e.collectionItemId}>
                  {e.collectionName} — {t(`items.${e.condition}`)}
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <p className="text-sm text-content-muted">
            {t("collector.ownership.notOwned")}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button requiresWrite onClick={() => setShowAdd(true)}>
            {t("collector.actions.addToCollection")}
          </Button>
          <Button requiresWrite variant="secondary" onClick={() => setShowWishlist(true)}>
            {t("collector.actions.addToWishlist")}
          </Button>
          {isAdmin && (
            <Button requiresWrite variant="secondary" onClick={() => setShowEdit(true)}>
              {t("catalogItemEdit.edit")}
            </Button>
          )}
        </div>

        <GlobalPriceCard catalogItemId={item.id} />

        <VariantsOverview itemId={item.id} catalogId={item.catalogId} />
        </div>
      </div>

      <UnassignedImages itemId={item.id} images={item.images ?? []} canEdit={isAdmin} />

      <PriceChartingUrlEditor kind="catalog" targetId={item.id} />

      <ItemSources item={item} />


      {isAdmin && (
        <CatalogItemPartsEditor itemId={item.id} catalogId={item.catalogId} />
      )}

      {isAdmin && (
        <div id="photo-editor">
          <PhotoEditor itemId={item.id} images={item.images ?? []} />
        </div>
      )}

      <PriceHistorySection catalogItemId={item.id} />

      <p className="text-sm">
        <Link to={listUrl} className="text-accent-fg hover:underline">
          ← {t("catalogUx.backToResults")}
        </Link>
      </p>

      <Modal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        title={t("collector.actions.addToCollection")}
      >
        {addError && <ErrorMessage message={addError} />}
        <AddToCollectionForm
          catalogItemId={item.id}
          onSubmit={handleAdd}
          onCancel={() => setShowAdd(false)}
        />
      </Modal>

      <Modal
        isOpen={showWishlist}
        onClose={() => setShowWishlist(false)}
        title={t("collector.actions.addToWishlist")}
      >
        <div className="flex flex-col gap-3">
          <Select
            label={t("collector.addToCollection.collection")}
            value={wishlistCollection}
            onChange={(e) => setWishlistCollection(e.target.value)}
            options={[
              { value: "", label: t("collector.addToCollection.chooseCollection") },
              ...collections.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          {wishlist.create.error && (
            <p role="alert" className="text-sm text-danger-fg">
              {describeApiError(wishlist.create.error, t, t("errors.saveFailed"))}
            </p>
          )}
          <div className="flex gap-2">
            <Button requiresWrite
              type="button"
              disabled={!wishlistCollection || wishlist.create.isPending}
              onClick={() =>
                wishlist.create.mutate(
                  {
                    collectionId: wishlistCollection,
                    catalogItemId: item.id,
                  },
                  { onSuccess: () => setShowWishlist(false) },
                )
              }
            >
              {t("collector.actions.addToWishlist")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowWishlist(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal
        isOpen={showEdit}
        onClose={() => setShowEdit(false)}
        title={t("catalogItemEdit.edit")}
      >
        <CatalogItemEditForm
          item={item}
          focusField={focusField}
          isLoading={updateItem.isPending}
          onSubmit={(data) =>
            updateItem.mutate(data, { onSuccess: () => setShowEdit(false) })
          }
          onCancel={() => setShowEdit(false)}
        />
        <MutationError error={updateItem.error} />
      </Modal>
    </div>
  );
}
