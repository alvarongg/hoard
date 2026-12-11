import { fetchApi } from "./api";
import type { ExistingValue, LookupMatch, LookupResponse, LookupValueField } from "../types/lookup";

export const lookupApi = {
  byCode: (code: string): Promise<LookupResponse> =>
    fetchApi<LookupResponse>(`/lookup?code=${encodeURIComponent(code)}`),

  byTitle: (query: string): Promise<LookupMatch[]> =>
    fetchApi<LookupMatch[]>(`/lookup/title?q=${encodeURIComponent(query)}`),

  /** Distinct values already stored for a free-text field (most used first). */
  values: (field: LookupValueField, q = "", limit = 50): Promise<ExistingValue[]> =>
    fetchApi<ExistingValue[]>(
      `/lookup/values?field=${field}&q=${encodeURIComponent(q)}&limit=${limit}`,
    ),
};
