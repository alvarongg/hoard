import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { WishlistItem, WishlistItemCreate, WishlistItemUpdate, Priority, Urgency } from "../../types/wishlist";
import { CurrencyChangeField } from "../ui/CurrencyChangeField";
import { Input } from "../ui/Input";
import { useCollections } from "../../hooks/useCollections";
import { SelectControl } from "../ui/Select";
import { VocabSelect } from "../ui/VocabSelect";
import { CONDITION_OPTIONS, normalizeCondition } from "../../lib/conditions";

/** "a, b ,, c" -> ["a", "b", "c"]; no tags -> null. */
function parseTags(raw: string): string[] | null {
  const tags = raw.split(",").map((tag) => tag.trim()).filter(Boolean);
  return tags.length > 0 ? tags : null;
}

interface WishlistFormProps {
  item?: WishlistItem | null;
  onSubmit: (data: WishlistItemCreate | WishlistItemUpdate) => void;
  onCancel: () => void;
  isLoading?: boolean;
}

/**
 * WishlistForm - Form component for creating/editing a wishlist item.
 *
 * Features:
 * - Priority and urgency selection
 * - Budget and condition settings
 * - Completeness requirements
 * - Accessible with proper labels and error states
 */
export function WishlistForm({ item, onSubmit, onCancel, isLoading }: WishlistFormProps) {
  const { t } = useTranslation();
  const isEditing = !!item;
  const { data: allCollections = [] } = useCollections();
  const [collectionIds, setCollectionIds] = useState<string[]>(item?.collectionIds ?? []);

  const [formData, setFormData] = useState({
    desiredCondition: normalizeCondition(item?.desiredCondition),
    desiredConditionMin: normalizeCondition(item?.desiredConditionMin),
    mustBeComplete: item?.mustBeComplete?.toString() ?? "true",
    desiredCompletenessDescription: item?.desiredCompletenessDescription ?? "",
    maxPrice: item?.maxPrice?.toString() ?? "",
    currency: item?.currency ?? "USD",
    specificVariantRequired: item?.specificVariantRequired?.toString() ?? "false",
    variantDescription: item?.variantDescription ?? "",
    priority: item?.priority?.toString() ?? "3",
    urgency: item?.urgency ?? "medium",
    notes: item?.notes ?? "",
    searchNotes: item?.searchNotes ?? "",
    tags: (item?.tags ?? []).join(", "),
    isActive: item?.isActive?.toString() ?? "true",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    const priorityNum = parseInt(formData.priority, 10);
    if (priorityNum < 1 || priorityNum > 5) {
      newErrors.priority = t("errors.wishlist.priorityRange");
    }

    const validUrgencies: Urgency[] = ["low", "medium", "high", "critical"];
    if (!validUrgencies.includes(formData.urgency as Urgency)) {
      newErrors.urgency = t("errors.wishlist.invalidUrgency");
    }

    if (formData.maxPrice && parseFloat(formData.maxPrice) < 0) {
      newErrors.maxPrice = t("errors.wishlist.maxPriceNegative");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const data: WishlistItemUpdate = {
      desiredCondition: formData.desiredCondition || null,
      desiredConditionMin: formData.desiredConditionMin || null,
      mustBeComplete: formData.mustBeComplete === "true",
      desiredCompletenessDescription: formData.desiredCompletenessDescription || null,
      maxPrice: formData.maxPrice ? parseFloat(formData.maxPrice) : null,
      currency: formData.currency,
      specificVariantRequired: formData.specificVariantRequired === "true",
      variantDescription: formData.variantDescription || null,
      priority: parseInt(formData.priority, 10) as Priority,
      urgency: formData.urgency as Urgency,
      notes: formData.notes || null,
      searchNotes: formData.searchNotes || null,
      tags: parseTags(formData.tags),
      isActive: formData.isActive === "true",
    };
    if (isEditing && collectionIds.length > 0) data.collectionIds = collectionIds;

    onSubmit(data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {isEditing && allCollections.length > 1 && (
        <fieldset className="rounded-md border border-border-strong p-3">
          <legend className="px-1 text-sm font-medium text-content">
            {t("wishlist.form.collections")}
          </legend>
          <ul className="grid gap-1 sm:grid-cols-2">
            {allCollections.map((c) => {
              const checked = collectionIds.includes(c.id);
              return (
                <li key={c.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={checked && collectionIds.length === 1}
                      onChange={(e) =>
                        setCollectionIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id),
                        )
                      }
                    />
                    {c.name}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="priority" className="block text-sm font-medium text-content">
            {t("wishlist.form.priority")}
          </label>
          <SelectControl
            id="priority"
            value={formData.priority}
            onChange={(e) => handleChange("priority", e.target.value)}
            aria-invalid={!!errors.priority}
            aria-describedby={errors.priority ? "priority-error" : undefined}
            className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="1">{t("wishlist.priority.critical")} (1)</option>
            <option value="2">{t("wishlist.priority.high")} (2)</option>
            <option value="3">{t("wishlist.priority.medium")} (3)</option>
            <option value="4">{t("wishlist.priority.low")} (4)</option>
            <option value="5">{t("wishlist.priority.lowest")} (5)</option>
          </SelectControl>
          {errors.priority && (
            <p id="priority-error" className="mt-1 text-sm text-danger-fg">
              {errors.priority}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="urgency" className="block text-sm font-medium text-content">
            {t("wishlist.form.urgency")}
          </label>
          <SelectControl
            id="urgency"
            value={formData.urgency}
            onChange={(e) => handleChange("urgency", e.target.value)}
            aria-invalid={!!errors.urgency}
            aria-describedby={errors.urgency ? "urgency-error" : undefined}
            className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="low">{t("wishlist.urgency.low")}</option>
            <option value="medium">{t("wishlist.urgency.medium")}</option>
            <option value="high">{t("wishlist.urgency.high")}</option>
            <option value="critical">{t("wishlist.urgency.critical")}</option>
          </SelectControl>
          {errors.urgency && (
            <p id="urgency-error" className="mt-1 text-sm text-danger-fg">
              {errors.urgency}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="maxPrice"
          label={t("wishlist.form.maxPrice")}
          type="number"
          step="0.01"
          min="0"
          value={formData.maxPrice}
          onChange={(e) => handleChange("maxPrice", e.target.value)}
          error={errors.maxPrice}
        />

        <CurrencyChangeField
          id="currency"
          label={t("wishlist.form.currency")}
          currency={formData.currency}
          amount={item?.maxPrice != null ? Number(item.maxPrice) : null}
          onChange={({ currency, amount }) =>
            setFormData((prev) => ({
              ...prev,
              currency,
              maxPrice: amount !== undefined ? String(amount) : prev.maxPrice,
            }))
          }
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <VocabSelect
          id="desiredCondition"
          label={t("wishlist.form.desiredCondition")}
          value={formData.desiredCondition}
          onChange={(value) => handleChange("desiredCondition", value)}
          options={CONDITION_OPTIONS}
        />
        <VocabSelect
          id="desiredConditionMin"
          label={t("wishlist.form.desiredConditionMin")}
          value={formData.desiredConditionMin}
          onChange={(value) => handleChange("desiredConditionMin", value)}
          options={CONDITION_OPTIONS}
        />
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="mustBeComplete"
          checked={formData.mustBeComplete === "true"}
          onChange={(e) => handleChange("mustBeComplete", e.target.checked.toString())}
          className="h-4 w-4 rounded border-border-strong text-accent-fg focus:ring-accent"
        />
        <label htmlFor="mustBeComplete" className="text-sm font-medium text-content">
          {t("wishlist.form.mustBeComplete")}
        </label>
      </div>

      {formData.mustBeComplete === "true" && (
        <div>
          <label htmlFor="desiredCompletenessDescription" className="block text-sm font-medium text-content">
            {t("wishlist.form.completenessDescription")}
          </label>
          <textarea
            id="desiredCompletenessDescription"
            value={formData.desiredCompletenessDescription}
            onChange={(e) => handleChange("desiredCompletenessDescription", e.target.value)}
            rows={2}
            className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="specificVariantRequired"
          checked={formData.specificVariantRequired === "true"}
          onChange={(e) => handleChange("specificVariantRequired", e.target.checked.toString())}
          className="h-4 w-4 rounded border-border-strong text-accent-fg focus:ring-accent"
        />
        <label htmlFor="specificVariantRequired" className="text-sm font-medium text-content">
          {t("wishlist.form.specificVariantRequired")}
        </label>
      </div>

      {formData.specificVariantRequired === "true" && (
        <Input
          id="variantDescription"
          label={t("wishlist.form.variantDescription")}
          value={formData.variantDescription}
          onChange={(e) => handleChange("variantDescription", e.target.value)}
        />
      )}

      <div>
        <label htmlFor="notes" className="block text-sm font-medium text-content">
          {t("wishlist.form.notes")}
        </label>
        <textarea
          id="notes"
          value={formData.notes}
          onChange={(e) => handleChange("notes", e.target.value)}
          rows={3}
          className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        />
      </div>

      <div>
        <label htmlFor="searchNotes" className="block text-sm font-medium text-content">
          {t("wishlist.form.searchNotes")}
        </label>
        <textarea
          id="searchNotes"
          value={formData.searchNotes}
          onChange={(e) => handleChange("searchNotes", e.target.value)}
          rows={2}
          className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        />
      </div>

      <Input
        id="tags"
        label={t("wishlist.form.tags")}
        value={formData.tags}
        onChange={(e) => handleChange("tags", e.target.value)}
        placeholder={t("wishlist.form.tagsHint")}
      />

      <div>
        <label htmlFor="isActive" className="block text-sm font-medium text-content">
          {t("wishlist.form.status")}
        </label>
        <SelectControl
          id="isActive"
          value={formData.isActive}
          onChange={(e) => handleChange("isActive", e.target.value)}
          className="mt-1 block w-full rounded-md border border-border-strong px-3 py-2 text-content focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="true">{t("wishlist.form.active")}</option>
          <option value="false">{t("wishlist.form.inactive")}</option>
        </SelectControl>
      </div>

      <div className="flex justify-end gap-3 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-content hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {t("common.cancel")}
        </button>
        <button
          type="submit"
          disabled={isLoading}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
        >
          {isLoading ? t("common.saving") : (isEditing ? t("common.save") : t("common.create"))}
        </button>
      </div>
    </form>
  );
}
