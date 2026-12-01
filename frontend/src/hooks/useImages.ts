import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { imagesApi } from "../services/imagesApi";
import type { ItemImage } from "../types/image";

function imagesKey(itemId: string) {
  return ["items", itemId, "images"] as const;
}

export function useImages(itemId: string) {
  const queryClient = useQueryClient();
  const key = imagesKey(itemId);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ["items", itemId] });
  };

  const query = useQuery<ItemImage[], Error>({
    queryKey: key,
    queryFn: () => imagesApi.list(itemId),
    enabled: !!itemId,
  });

  const upload = useMutation<ItemImage, Error, File | { file: File; componentKey?: string | null }>({
    mutationFn: (arg) =>
      arg instanceof File
        ? imagesApi.upload(itemId, arg)
        : imagesApi.upload(itemId, arg.file, arg.componentKey),
    onSuccess: refresh,
  });

  const update = useMutation<
    ItemImage,
    Error,
    { id: string; data: { componentKey?: string | null; isPrimary?: boolean } }
  >({
    mutationFn: ({ id, data }) => imagesApi.update(id, data),
    onSuccess: refresh,
  });

  const reorder = useMutation<ItemImage[], Error, string[]>({
    mutationFn: (ids) => imagesApi.reorder(itemId, ids),
    onSuccess: refresh,
  });

  const remove = useMutation<void, Error, string>({
    mutationFn: (imageId) => imagesApi.delete(imageId),
    onSuccess: refresh,
  });

  return { ...query, upload, update, reorder, remove };
}
