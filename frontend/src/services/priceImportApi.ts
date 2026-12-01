import { API_BASE_URL, ApiError, toCamelCase } from "./api";
import type {
  PriceImportField,
  PriceImportOptions,
  PriceImportReport,
} from "../types/priceImport";

/** Backend field names are snake_case; the mapping keys follow. */
function snake(field: string): string {
  return field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

export function serializeOptions(options: PriceImportOptions): string {
  const mapping: Record<string, string> = {};
  for (const [field, column] of Object.entries(options.mapping)) {
    if (column) mapping[snake(field as PriceImportField)] = column;
  }
  return JSON.stringify({
    mapping,
    currency: options.currency,
    condition: options.condition,
    is_complete: options.isComplete,
    source: options.source || null,
    on_duplicate: options.onDuplicate,
  });
}

async function send(
  endpoint: string,
  file: File,
  options: PriceImportOptions,
): Promise<PriceImportReport> {
  const form = new FormData();
  form.append("file", file);
  form.append("options", serializeOptions(options));
  const response = await fetch(`${API_BASE_URL}${endpoint}`, { method: "POST", body: form });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "detail" in body) {
        detail = String((body as { detail: unknown }).detail);
      }
    } catch {
      /* keep statusText */
    }
    throw new ApiError(response.status, response.statusText, detail);
  }
  return toCamelCase<PriceImportReport>(await response.json());
}

export const priceImportApi = {
  preview: (file: File, options: PriceImportOptions) =>
    send("/price-import/preview", file, options),
  commit: (file: File, options: PriceImportOptions) =>
    send("/price-import/commit", file, options),
};
