import type { TFunction } from "i18next";
import { ApiError } from "../services/api";

/** "Este ítem es de otra categoría (X). Esta colección es de una sola categoría (Y)..." */
const OTHER_CATEGORY = /es de otra categoría \((.+?)\)\..*?sola categoría \((.+?)\)/s;

/** Known backend messages (English or Spanish) mapped to translated keys. */
const KNOWN_DETAILS: ReadonlyArray<[RegExp, string]> = [
  [OTHER_CATEGORY, "errors.api.itemOtherCategory"],
  [/sub-category '.*' does not exist/i, "errors.api.subCategoryNotFound"],
  [/must belong to the same category/i, "errors.api.subCategoriesSameCategory"],
  [/at least one sub-category|required for single_category/i, "errors.api.subCategoryRequired"],
  [/active collection named .* already exists/i, "errors.api.duplicateName"],
];

const SERVER_ERROR_MIN = 500;

/** A readable, translated message for an error thrown by ``fetchApi``. */
export function describeApiError(error: unknown, t: TFunction, fallback: string): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }
  if (error.status >= SERVER_ERROR_MIN) return t("errors.api.server");
  const known = KNOWN_DETAILS.find(([pattern]) => pattern.test(error.detail));
  if (known) {
    const match = known[0].exec(error.detail);
    return t(known[1], { item: match?.[1], collection: match?.[2] });
  }
  const fields = Object.keys(error.fieldErrors);
  if (fields.length > 0) return t("errors.api.validationFields", { fields: error.detail });
  return error.detail || fallback;
}

/** True when a single-category collection rejected an item of another main category. */
export function isOtherCategoryError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && OTHER_CATEGORY.test(error.detail);
}

/** Per-field backend messages (request validation), keyed by snake_case field. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fieldErrors : {};
}
