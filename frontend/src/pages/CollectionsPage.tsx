import { useCanWrite } from "../hooks/useCanWrite";
import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useCollections } from "../hooks/useCollections";
import { useMainCategories, useSubCategories } from "../hooks/useCategories";
import { CollectionList } from "../components/collections/CollectionList";
import { CollectionForm } from "../components/collections/CollectionForm";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { useAnnouncement } from "../hooks/useAnnouncement";
import { useCatalogs } from "../hooks/useCatalogs";
import { CollectionSubCategoriesEditor } from "../components/collections/CollectionSubCategoriesEditor";
import { CollectionCatalogsSection } from "../components/collector/CollectionCatalogsSection";
import { describeApiError } from "../lib/apiErrors";

export function CollectionsPage() {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const navigate = useNavigate();
  const announce = useAnnouncement();
  const { data, isLoading, error, create, update, remove } = useCollections();
  const catalogs = useCatalogs();
  const [managedId, setManagedId] = useState<string | null>(null);
  const managed = data?.find((collection) => collection.id === managedId);
  const managedSubCategories = useSubCategories(managed?.mainCategoryId ?? "");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedMainCategoryId, setSelectedMainCategoryId] = useState("");
  const mainCategories = useMainCategories();
  const subCategories = useSubCategories(selectedMainCategoryId);

  const handleEdit = useCallback(
    (id: string) => {
      navigate(`/collections/${id}`);
    },
    [navigate],
  );

  const handleDelete = useCallback(
    (id: string) => {
      if (window.confirm(t("collections.deleteConfirm"))) {
        remove.mutate(id, {
          onSuccess: () => announce(t("collections.announceDeleted")),
          onError: () =>
            announce(t("collections.announceDeleteError"), "assertive"),
        });
      }
    },
    [remove, t, announce],
  );

  const handleCreate = useCallback(
    (formData: {
      name: string;
      description: string;
      collectionType: string;
      restrictedToSubCategoryId: string;
      subCategoryIds: string[];
    }) => {
      create.mutate(
        {
          name: formData.name,
          description: formData.description || undefined,
          collectionType: formData.collectionType as "single_category" | "multi_category" | "mixed",
          restrictedToSubCategoryId: formData.restrictedToSubCategoryId || undefined,
          subCategoryIds:
            formData.subCategoryIds.length > 0 ? formData.subCategoryIds : undefined,
        },
        { onSuccess: () => {
          setShowCreateModal(false);
          setSelectedMainCategoryId("");
          announce(t("collections.announceCreated", { name: formData.name }));
        },
          onError: () =>
            announce(t("collections.announceCreateError"), "assertive"),
        },
      );
    },
    [create, t, announce],
  );

  const handleSaveSubCategories = useCallback(
    (subCategoryIds: string[]) => {
      if (!managed) return;
      update.mutate(
        { id: managed.id, data: { subCategoryIds } },
        {
          onSuccess: (saved) => {
            announce(
              t("collections.announceSubCategoriesSaved", {
                catalogs: saved.autoAssignedCatalogIds?.length ?? 0,
                items: saved.orphanedItemCount ?? 0,
              }),
            );
          },
          onError: () =>
            announce(t("collections.announceSubCategoriesError"), "assertive"),
        },
      );
    },
    [managed, update, t, announce],
  );

  function handleCloseModal() {
    setShowCreateModal(false);
    setSelectedMainCategoryId("");
    create.reset();
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-content">
          {t("collections.title")}
        </h1>
        {canWrite && (
          <Button requiresWrite
            onClick={() => setShowCreateModal(true)}
            aria-label={t("collections.create")}
          >
            {t("collections.create")}
          </Button>
        )}
      </div>

      <section className="mt-6" aria-label={t("collections.title")}>
        <h2 className="sr-only">{t("collections.title")}</h2>
        <CollectionList
          collections={data ?? []}
          isLoading={isLoading}
          error={error}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onManageSubCategories={setManagedId}
        />
      </section>

      <Modal
        isOpen={showCreateModal}
        onClose={handleCloseModal}
        title={t("collections.create")}
      >
        <CollectionForm
          catalogs={catalogs.data ?? []}
          mainCategories={mainCategories.data ?? []}
          subCategories={subCategories.data ?? []}
          onMainCategoryChange={setSelectedMainCategoryId}
          onSubmit={handleCreate}
          onCancel={handleCloseModal}
          isLoading={create.isPending}
          submitError={create.error}
        />
      </Modal>

      <Modal
        isOpen={managed !== undefined}
        onClose={() => setManagedId(null)}
        title={t("collections.manageSubCategoriesTitle", { name: managed?.name ?? "" })}
      >
        {managed && (
          <div className="space-y-4">
            <CollectionSubCategoriesEditor
              key={(managed.subCategoryIds ?? []).join(",")}
              currentIds={managed.subCategoryIds ?? []}
              subCategories={managedSubCategories.data ?? []}
              catalogs={catalogs.data ?? []}
              onSave={handleSaveSubCategories}
              onCancel={() => setManagedId(null)}
              isSaving={update.isPending}
              error={
                update.isError
                  ? describeApiError(update.error, t, t("collections.announceSubCategoriesError"))
                  : undefined
              }
            />
            {update.data && update.data.id === managed.id && (
              <p role="status" className="text-sm text-content">
                {t("collections.subCategoriesSavedSummary", {
                  catalogs: update.data.autoAssignedCatalogIds?.length ?? 0,
                  items: update.data.orphanedItemCount ?? 0,
                })}
              </p>
            )}
            <CollectionCatalogsSection collectionId={managed.id} />
          </div>
        )}
      </Modal>
    </div>
  );
}
