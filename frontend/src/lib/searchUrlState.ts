import type { CatalogSearchFilters } from "../types/search";

const TEXT_KEYS = [
  "q",
  "mainCategoryId",
  "subCategoryId",
  "language",
  "region",
  "manufacturer",
  "publisher",
  "developer",
  "brand",
  "rarity",
] as const;
const NUMBER_KEYS = ["yearMin", "yearMax"] as const;

/** Reads the search filters from the URL query string (unknown keys are ignored). */
export function filtersFromParams(params: URLSearchParams): CatalogSearchFilters {
  const filters: CatalogSearchFilters = {};
  for (const key of TEXT_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  for (const key of NUMBER_KEYS) {
    const value = Number.parseInt(params.get(key) ?? "", 10);
    if (Number.isFinite(value)) filters[key] = value;
  }
  return filters;
}

/** Serializes the filters into a query string, skipping empty values. */
export function filtersToParams(filters: CatalogSearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of TEXT_KEYS) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  for (const key of NUMBER_KEYS) {
    const value = filters[key];
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  return params;
}

/** Number of active filters, not counting the free-text query. */
export function countActiveFilters(filters: CatalogSearchFilters): number {
  return Object.entries(filters).filter(
    ([key, value]) => key !== "q" && value !== undefined && value !== null && value !== "",
  ).length;
}
