import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Collection } from "../../types/collection";
import { useCollections } from "../../hooks/useCollections";
import { useSubCategories } from "../../hooks/useCategories";
import { useCatalogs } from "../../hooks/useCatalogs";
import { useAnnouncement } from "../../hooks/useAnnouncement";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { CollectionSubCategoriesEditor } from "./CollectionSubCategoriesEditor";

/** Opens the sub-categories editor from the collection detail (single_category only). */
export function ManageSubCategoriesButton({ collection }: { collection: Collection }) {
  const { t } = useTranslation();
  const announce = useAnnouncement();
  const [open, setOpen] = useState(false);
  const { update } = useCollections();
  const catalogs = useCatalogs();
  const subCategories = useSubCategories(collection.mainCategoryId ?? "");
  if (collection.collectionType !== "single_category") return null;

  const save = (subCategoryIds: string[]) =>
    update.mutate(
      { id: collection.id, data: { subCategoryIds } },
      {
        onSuccess: (saved) =>
          announce(
            t("collections.announceSubCategoriesSaved", {
              catalogs: saved.autoAssignedCatalogIds?.length ?? 0,
              items: saved.orphanedItemCount ?? 0,
            }),
          ),
        onError: () => announce(t("collections.announceSubCategoriesError"), "assertive"),
      },
    );

  return (
    <>
      <Button
        requiresWrite
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={t("collections.manageSubCategoriesLabel", { name: collection.name })}
      >
        {t("collections.manageSubCategories")}
      </Button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={t("collections.manageSubCategoriesTitle", { name: collection.name })}
      >
        <CollectionSubCategoriesEditor
          key={(collection.subCategoryIds ?? []).join(",")}
          currentIds={collection.subCategoryIds ?? []}
          subCategories={subCategories.data ?? []}
          catalogs={catalogs.data ?? []}
          onSave={save}
          onCancel={() => setOpen(false)}
          isSaving={update.isPending}
          error={update.isError ? t("collections.announceSubCategoriesError") : undefined}
        />
      </Modal>
    </>
  );
}
