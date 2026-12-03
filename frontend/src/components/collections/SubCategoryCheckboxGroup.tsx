import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { SubCategory } from "../../types/category";

interface SubCategoryCheckboxGroupProps {
  options: SubCategory[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  error?: string;
  disabled?: boolean;
}

/** Multi-select of sub-categories (a fieldset of checkboxes). */
export function SubCategoryCheckboxGroup({
  options,
  selectedIds,
  onChange,
  error,
  disabled = false,
}: SubCategoryCheckboxGroupProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const errorId = `${baseId}-error`;

  function toggle(id: string) {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((current) => current !== id)
      : [...selectedIds, id];
    onChange(next);
  }

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={error ? errorId : undefined}
      aria-invalid={error ? true : undefined}
      className="flex flex-col gap-1"
    >
      <legend className="text-sm font-medium text-content">
        {t("collections.form.subCategories")}
      </legend>
      <p className="text-xs text-content-muted">
        {t("collections.form.subCategoriesHint")}
      </p>
      <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((sub) => {
          const id = `${baseId}-${sub.id}`;
          return (
            <li key={sub.id} className="flex items-center gap-2 text-sm">
              <input
                id={id}
                type="checkbox"
                checked={selectedIds.includes(sub.id)}
                onChange={() => toggle(sub.id)}
              />
              <label htmlFor={id}>{sub.name}</label>
            </li>
          );
        })}
      </ul>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
      )}
    </fieldset>
  );
}
