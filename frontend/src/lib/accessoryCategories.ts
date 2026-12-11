import type { TFunction } from "i18next";

/** Suggested protection/accessory categories (keys from schema.sql); other text is free. */
export const ACCESSORY_CATEGORY_KEYS = [
  "protective_case", "sleeve", "display_stand", "storage_box", "grading_holder",
] as const;

export function accessoryCategoryLabel(t: TFunction, value: string): string {
  return (ACCESSORY_CATEGORY_KEYS as readonly string[]).includes(value)
    ? t(`accessories.categories.${value}`)
    : value;
}
