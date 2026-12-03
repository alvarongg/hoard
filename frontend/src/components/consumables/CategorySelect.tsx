import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CATEGORY_GROUP_ORDER,
  CATEGORY_META,
  categoryGroup,
  categoryIcon,
} from "../../lib/consumableCategories";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

/** Value of the "Other category..." option; never stored. */
export const CUSTOM_CATEGORY = "__custom__";

interface CategorySelectProps {
  value: string;
  /** Built-in categories plus the custom ones already in use. */
  categories: string[];
  onChange: (value: string) => void;
}

/**
 * Real ``<select>`` with one ``<optgroup>`` per group, every option showing its icon and
 * translated label, plus "Other category..." that reveals a text field for your own.
 * (A datalist filters by the typed text, so a prefilled value hid all the other options.)
 */
export function CategorySelect({ value, categories, onChange }: CategorySelectProps) {
  const { t } = useTranslation();
  const known = new Set([...Object.keys(CATEGORY_META), ...categories]);
  const [custom, setCustom] = useState(() => value !== "" && !known.has(value));
  const ordered = CATEGORY_GROUP_ORDER.flatMap((group) =>
    [...known].filter((category) => categoryGroup(category) === group),
  );
  const options = ordered.map((category) => ({
    value: category,
    label: `${categoryIcon(category)} ${t(`consumables.categories.${category}`, { defaultValue: category })}`,
    group: t(`consumables.categoryGroups.${categoryGroup(category)}`),
  }));
  options.push({
    value: CUSTOM_CATEGORY,
    label: `✏ ${t("consumables.customCategory")}`,
    group: t(`consumables.categoryGroups.other`),
  });

  const select = (next: string) => {
    if (next === CUSTOM_CATEGORY) {
      setCustom(true);
      onChange("");
      return;
    }
    setCustom(false);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <Select
        label={t("consumables.category")}
        options={options}
        value={custom ? CUSTOM_CATEGORY : value}
        onChange={(e) => select(e.target.value)}
      />
      {custom && (
        <Input
          label={t("consumables.customCategoryName")}
          value={value}
          maxLength={100}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      )}
    </div>
  );
}
