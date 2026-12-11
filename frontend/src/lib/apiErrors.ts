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

const METHOD_NOT_ALLOWED = 405;
const VALUE_ERROR_PREFIX = /Value error, /g;

/** Strips pydantic noise ("Value error, ...") so the message reads as a sentence. */
function cleanDetail(detail: string): string {
  return detail.replace(VALUE_ERROR_PREFIX, "").trim();
}

/**
 * A readable, translated message for an error thrown by ``fetchApi``.
 * Never returns an empty string: with no usable text it returns ``fallback``
 * (or the generic "could not save" text when ``fallback`` is blank).
 */
export function describeApiError(error: unknown, t: TFunction, fallback: string): string {
  const safeFallback = fallback.trim() || t("errors.saveFailed");
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message.trim() ? error.message : safeFallback;
  }
  if (error.status >= SERVER_ERROR_MIN) return t("errors.api.server");
  if (error.status === METHOD_NOT_ALLOWED) return safeFallback;
  const known = KNOWN_DETAILS.find(([pattern]) => pattern.test(error.detail));
  if (known) {
    const match = known[0].exec(error.detail);
    return t(known[1], { item: match?.[1], collection: match?.[2] });
  }
  const detail = cleanDetail(error.detail);
  if (Object.keys(error.fieldErrors).length > 0 && detail) {
    return t("errors.api.validationFields", { fields: detail });
  }
  return detail || safeFallback;
}

/** True when a single-category collection rejected an item of another main category. */
export function isOtherCategoryError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && OTHER_CATEGORY.test(error.detail);
}

/** Per-field backend messages (request validation), keyed by snake_case field. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fieldErrors : {};
}
