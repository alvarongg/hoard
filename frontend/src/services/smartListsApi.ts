import { fetchApi, toSnakeCase } from "./api";
import type { SearchResult } from "../types/dashboard";
import type { SmartList, SmartListCreate, TagCount } from "../types/smartList";

export const smartListsApi = {
  list: (): Promise<SmartList[]> => fetchApi<SmartList[]>("/smart-lists"),
  create: (data: SmartListCreate): Promise<SmartList> =>
    fetchApi<SmartList>("/smart-lists", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),
  remove: (id: string): Promise<void> => fetchApi<void>(`/smart-lists/${id}`, { method: "DELETE" }),
  items: (id: string, page = 1): Promise<SearchResult> =>
    fetchApi<SearchResult>(`/smart-lists/${id}/items?page=${page}`),
  tags: (): Promise<TagCount[]> => fetchApi<TagCount[]>("/tags"),
};
