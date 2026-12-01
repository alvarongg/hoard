import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { shelfApi } from "../services/shelfApi";
import type { ShelfGroupBy, ShelfSort } from "../types/shelf";

export const SHELF_PAGE_SIZE = 300;

export function useShelf(
  collectionId: string | undefined,
  opts: { groupBy: ShelfGroupBy; sort: ShelfSort; q: string },
) {
  return useInfiniteQuery({
    queryKey: ["shelf", collectionId, opts],
    enabled: Boolean(collectionId),
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      shelfApi.page(collectionId as string, { ...opts, skip: pageParam, limit: SHELF_PAGE_SIZE }),
    getNextPageParam: (last) => {
      const next = last.skip + last.items.length;
      return next < last.total && last.items.length > 0 ? next : undefined;
    },
  });
}
