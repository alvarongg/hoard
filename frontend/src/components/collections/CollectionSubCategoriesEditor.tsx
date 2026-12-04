import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SubCategory } from "../../types/category";
import type { Catalog } from "../../types/catalog";
import { Button } from "../ui/Button";
import { SubCategoryCheckboxGroup } from "./SubCategoryCheckboxGroup";
import { AutoCatalogsPreview } from "./AutoCatalogsPreview";

interface CollectionSubCategoriesEditorProps {
  /** Sub-categories currently saved on the collection. */
  currentIds: string[];
  /** Every sub-category of the collection's category. */
  subCategories: SubCategory[];
  catalogs: Catalog[];
  onSave: (subCategoryIds: string[]) => void;
  onCancel: () => void;
  isSaving: boolean;
  error?: string;
}

/** Edit the sub-categories of a single_category collection after creation. */
export function CollectionSubCategoriesEditor({
  currentIds,
  subCategories,
  catalogs,
  onSave,
  onCancel,
  isSaving,
  error,
}: CollectionSubCategoriesEditorProps) {
  const { t } = useTranslation();
  const [selectedIds, setSelectedIds] = useState<string[]>(currentIds);
  const [validation, setValidation] = useState<string>();

  const removedCount = currentIds.filter((id) => !selectedIds.includes(id)).length;
  const newIds = selectedIds.filter((id) => !currentIds.includes(id));

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (selectedIds.length === 0) {
      setValidation(t("collections.form.subCategoryRequired"));
      return;
    }
    setValidation(undefined);
    onSave(selectedIds);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <SubCategoryCheckboxGroup
        options={subCategories}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
        error={validation}
      />
      {removedCount > 0 && (
        <p role="status" className="text-sm text-warning-fg">
          {t("collections.form.removeSubCategoryWarning", { count: removedCount })}
        </p>
      )}
      {newIds.length > 0 && (
        <AutoCatalogsPreview catalogs={catalogs} selectedSubCategoryIds={newIds} />
      )}
      {error && (
        <p role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button requiresWrite type="submit" isLoading={isSaving}>
          {t("common.save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
