import type { TFunction } from "i18next";
import { ApiError } from "../services/api";

/** Known backend messages (English or Spanish) mapped to translated keys. */
const KNOWN_DETAILS: ReadonlyArray<[RegExp, string]> = [
  [/catálogo .* no pertenece a las sub-categorías/i, "errors.api.catalogOutsideSubCategories"],
  [/no pertenece a la sub-categoría|does not match collection sub-categories/i,
    "errors.api.itemOutsideSubCategories"],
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
  if (known) return t(known[1]);
  const fields = Object.keys(error.fieldErrors);
  if (fields.length > 0) return t("errors.api.validationFields", { fields: error.detail });
  return error.detail || fallback;
}

/** Per-field backend messages (request validation), keyed by snake_case field. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fieldErrors : {};
}
