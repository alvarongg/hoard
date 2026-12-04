import { useState } from "react";
import { useTranslation } from "react-i18next";
import { collectionFormErrors } from "../../lib/collectionFormErrors";
import type { CollectionType } from "../../types/collection";
import type { MainCategory, SubCategory } from "../../types/category";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import type { Catalog } from "../../types/catalog";
import { SubCategoryCheckboxGroup } from "./SubCategoryCheckboxGroup";
import { AutoCatalogsPreview } from "./AutoCatalogsPreview";
import { Button } from "../ui/Button";

interface CollectionFormData {
  name: string;
  description: string;
  collectionType: CollectionType;
  /** First selected sub-category (legacy single-value field). */
  restrictedToSubCategoryId: string;
  subCategoryIds: string[];
}

interface CollectionFormProps {
  initialData?: Partial<CollectionFormData>;
  /** Catalogs known to the app; used to preview which ones get linked automatically. */
  catalogs?: Catalog[];
  mainCategories: MainCategory[];
  subCategories: SubCategory[];
  onMainCategoryChange: (mainCategoryId: string) => void;
  onSubmit: (data: CollectionFormData) => void;
  onCancel: () => void;
  isLoading: boolean;
  /** Error returned by the last submit; shown next to the field it concerns. */
  submitError?: unknown;
}

const COLLECTION_TYPE_OPTIONS: CollectionType[] = [
  "single_category",
  "multi_category",
  "mixed",
];

export function CollectionForm({
  initialData,
  catalogs = [],
  mainCategories,
  subCategories,
  onMainCategoryChange,
  onSubmit,
  onCancel,
  isLoading,
  submitError,
}: CollectionFormProps) {
  const { t } = useTranslation();
  const serverErrors = collectionFormErrors(submitError, t);

  const [name, setName] = useState(initialData?.name ?? "");
  const [description, setDescription] = useState(
    initialData?.description ?? "",
  );
  const [collectionType, setCollectionType] = useState<CollectionType>(
    initialData?.collectionType ?? "single_category",
  );
  const [mainCategoryId, setMainCategoryId] = useState("");
  const [subCategoryIds, setSubCategoryIds] = useState<string[]>(
    initialData?.subCategoryIds ??
      (initialData?.restrictedToSubCategoryId
        ? [initialData.restrictedToSubCategoryId]
        : []),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sub-categories belong to one category: changing it clears the selection
  // (done here, not in an effect, so initial values survive the first render).
  function handleMainCategoryChange(id: string) {
    if (id !== mainCategoryId) setSubCategoryIds([]);
    setMainCategoryId(id);
    onMainCategoryChange(id);
  }

  function validate(): boolean {
    const newErrors: Record<string, string> = {};

    if (!name.trim()) {
      newErrors.name = t("collections.form.nameRequired");
    }

    if (collectionType === "single_category" && subCategoryIds.length === 0) {
      newErrors.subCategory = t("collections.form.subCategoryRequired");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;

    // Only single-category collections are restricted; a selection made before
    // switching type must not leak into multi-category or mixed ones.
    const chosen = collectionType === "single_category" ? subCategoryIds : [];
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      collectionType,
      restrictedToSubCategoryId: chosen[0] ?? "",
      subCategoryIds: chosen,
    });
  }

  const typeOptions = COLLECTION_TYPE_OPTIONS.map((type) => ({
    value: type,
    label: t(`collections.${type === "single_category" ? "singleCategory" : type === "multi_category" ? "multiCategory" : "mixed"}`),
  }));

  const mainCategoryOptions = mainCategories.map((mc) => ({
    value: mc.id,
    label: mc.name,
  }));

  const showCategorySelectors = collectionType === "single_category";

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Input
        label={t("collections.name")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name ?? serverErrors.name}
        required
      />

      <Input
        label={t("collections.description")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />

      <Select
        label={t("collections.type")}
        options={typeOptions}
        value={collectionType}
        onChange={(e) =>
          setCollectionType(e.target.value as CollectionType)
        }
      />

      {showCategorySelectors && (
        <>
          <Select
            label={t("collections.form.mainCategory")}
            options={mainCategoryOptions}
            value={mainCategoryId}
            onChange={(e) => handleMainCategoryChange(e.target.value)}
            placeholder={t("collections.form.selectMainCategory")}
            error={errors.mainCategory}
          />

          <SubCategoryCheckboxGroup
            options={subCategories}
            selectedIds={subCategoryIds}
            onChange={setSubCategoryIds}
            error={errors.subCategory ?? serverErrors.subCategory}
            disabled={!mainCategoryId}
          />

          <AutoCatalogsPreview
            catalogs={catalogs}
            selectedSubCategoryIds={subCategoryIds}
          />
        </>
      )}

      {serverErrors.general && (
        <p role="alert" className="text-sm text-danger-fg">
          {serverErrors.general}
        </p>
      )}

      <div className="flex gap-2 pt-2">
        <Button requiresWrite type="submit" isLoading={isLoading}>
          {t("common.save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
