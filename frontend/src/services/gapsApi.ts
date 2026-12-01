import { fetchApi } from "./api";
import type { GapsOverview, MissingPage, MissingSort } from "../types/gaps";

export const gapsApi = {
  overview: (collectionId: string): Promise<GapsOverview> =>
    fetchApi<GapsOverview>(`/collections/${collectionId}/gaps`),

  missing: (
    collectionId: string,
    catalogId: string,
    opts: { sort: MissingSort; q: string; skip: number; limit: number },
  ): Promise<MissingPage> => {
    const sp = new URLSearchParams({
      sort: opts.sort,
      skip: String(opts.skip),
      limit: String(opts.limit),
    });
    if (opts.q) sp.set("q", opts.q);
    return fetchApi<MissingPage>(
      `/collections/${collectionId}/gaps/catalogs/${catalogId}/missing?${sp.toString()}`,
    );
  },
};
