import type { TFunction } from "i18next";
import { ApiError } from "../services/api";
import { apiFieldErrors, describeApiError } from "./apiErrors";

export interface CollectionFormErrors {
  name?: string;
  subCategory?: string;
  general?: string;
}

const SUB_CATEGORY_FIELDS = ["sub_category_ids", "restricted_to_sub_category_id"];
const SUB_CATEGORY_DETAIL = /sub[-_ ]?categor/i;
const DUPLICATE_STATUS = 409;

/** Places a failed create/update of a collection next to the field it concerns. */
export function collectionFormErrors(error: unknown, t: TFunction): CollectionFormErrors {
  if (!error) return {};
  const message = describeApiError(error, t, t("collections.announceCreateError"));
  const fields = apiFieldErrors(error);
  if (fields.name) return { name: fields.name };
  if (SUB_CATEGORY_FIELDS.some((field) => field in fields)) return { subCategory: message };
  if (error instanceof ApiError && error.status === DUPLICATE_STATUS) return { name: message };
  if (error instanceof ApiError && error.status < 500 && SUB_CATEGORY_DETAIL.test(error.detail)) {
    return { subCategory: message };
  }
  return { general: message };
}
