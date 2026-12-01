import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { collectionItemsApi, type CollectionItemFilters } from "../services/collectionItemsApi";
import type {
  CollectionItem,
  CollectionItemCreate,
  CollectionItemUpdate,
  ItemParts,
  PartInput,
} from "../types/item";

function itemsKey(collectionId: string) {
  return ["collections", collectionId, "items"] as const;
}

export function useCollectionItems(collectionId: string, filters: CollectionItemFilters = {}) {
  const queryClient = useQueryClient();
  const key = itemsKey(collectionId);
  const hasFilters = Object.values(filters).some((v) => v !== undefined && v !== "");

  const query = useQuery<CollectionItem[], Error>({
    queryKey: hasFilters ? [...key, filters] : key,
    queryFn: () => collectionItemsApi.list(collectionId, 0, 100, filters),
    enabled: !!collectionId,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ["items"] });
    queryClient.invalidateQueries({ queryKey: ["wishlist"] });
    queryClient.invalidateQueries({ queryKey: ["duplicate-check"] });
  };

  const addItem = useMutation<CollectionItem, Error, CollectionItemCreate>({
    mutationFn: (data) => collectionItemsApi.add(collectionId, data),
    onSuccess: invalidate,
  });

  const updateItem = useMutation<
    CollectionItem,
    Error,
    { id: string; data: CollectionItemUpdate }
  >({
    mutationFn: ({ id, data }) => collectionItemsApi.update(id, data),
    onSuccess: invalidate,
  });

  const removeItem = useMutation<void, Error, string>({
    mutationFn: (id) => collectionItemsApi.delete(id),
    onSuccess: invalidate,
  });

  return { ...query, addItem, updateItem, removeItem };
}

/** One owned copy (item page) with its parts and collection memberships. */
export function useCollectionItem(itemId: string | undefined) {
  const qc = useQueryClient();
  const id = itemId ?? "";
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["items", id] });
    qc.invalidateQueries({ queryKey: ["collections"] });
    qc.invalidateQueries({ queryKey: ["audit"] });
    qc.invalidateQueries({ queryKey: ["tags"] });
  };

  const item = useQuery<CollectionItem, Error>({
    queryKey: ["items", id],
    queryFn: () => collectionItemsApi.get(id),
    enabled: !!id,
  });

  const parts = useQuery<ItemParts, Error>({
    queryKey: ["items", id, "parts"],
    queryFn: () => collectionItemsApi.parts(id),
    enabled: !!id,
  });

  const update = useMutation<CollectionItem, Error, CollectionItemUpdate>({
    mutationFn: (data) => collectionItemsApi.update(id, data),
    onSuccess: refresh,
  });

  const updateParts = useMutation<ItemParts, Error, PartInput[]>({
    mutationFn: (p) => collectionItemsApi.updateParts(id, p),
    onSuccess: refresh,
  });

  const addToCollection = useMutation<CollectionItem, Error, string>({
    mutationFn: (collectionId) => collectionItemsApi.addToCollection(id, collectionId),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["wishlist"] });
    },
  });

  const removeFromCollection = useMutation<CollectionItem, Error, string>({
    mutationFn: (collectionId) => collectionItemsApi.removeFromCollection(id, collectionId),
    onSuccess: refresh,
  });

  const remove = useMutation<void, Error, void>({
    mutationFn: () => collectionItemsApi.delete(id),
    onSuccess: refresh,
  });

  return { item, parts, update, updateParts, addToCollection, removeFromCollection, remove };
}
