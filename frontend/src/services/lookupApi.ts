import { fetchApi } from "./api";
import type { LookupMatch, LookupResponse } from "../types/lookup";

export const lookupApi = {
  byCode: (code: string): Promise<LookupResponse> =>
    fetchApi<LookupResponse>(`/lookup?code=${encodeURIComponent(code)}`),

  byTitle: (query: string): Promise<LookupMatch[]> =>
    fetchApi<LookupMatch[]>(`/lookup/title?q=${encodeURIComponent(query)}`),
};
