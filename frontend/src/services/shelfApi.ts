import { fetchApi } from "./api";
import type { ShelfGroupBy, ShelfPage, ShelfSort } from "../types/shelf";

export interface ShelfQuery {
  groupBy: ShelfGroupBy;
  sort: ShelfSort;
  q: string;
  skip: number;
  limit: number;
}

export const shelfApi = {
  page: (collectionId: string, query: ShelfQuery): Promise<ShelfPage> => {
    const sp = new URLSearchParams({
      group_by: query.groupBy,
      sort: query.sort,
      skip: String(query.skip),
      limit: String(query.limit),
    });
    if (query.q) sp.set("q", query.q);
    return fetchApi<ShelfPage>(`/collections/${collectionId}/shelf?${sp.toString()}`);
  },
};
