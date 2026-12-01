import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { catalogSearchApi, type ImageInput } from "../services/catalogSearchApi";
import { useVariantPrefs } from "../lib/variantPrefs";
import { toApiQuery, type SearchState } from "../lib/catalogSearchState";

export function useCatalogItemSearch(
  state: SearchState,
  catalogId?: string,
  collectionId?: string,
  options: { group?: boolean } = {},
) {
  const prefs = useVariantPrefs();
  const group = (options.group ?? true) && prefs.group;
  const query = toApiQuery(state, {
    catalogId,
    collectionId,
    group,
    preferRegion: prefs.preferRegion,
    preferLanguage: prefs.preferLanguage,
  });
  return useQuery({
    queryKey: ["catalog-search", query],
    queryFn: () => catalogSearchApi.search(query),
    placeholderData: keepPreviousData,
  });
}

export function useVariants(itemId: string | undefined) {
  return useQuery({
    queryKey: ["catalog-item", itemId, "variants"],
    queryFn: () => catalogSearchApi.variants(itemId as string),
    enabled: Boolean(itemId),
  });
}

export function useRegionalVariants(itemId: string | undefined) {
  return useQuery({
    queryKey: ["catalog-item", itemId, "regional-variants"],
    queryFn: () => catalogSearchApi.regionalVariants(itemId as string),
    enabled: Boolean(itemId),
  });
}

export function useItemComponents(itemId: string | undefined) {
  return useQuery({
    queryKey: ["catalog-item", itemId, "components"],
    queryFn: () => catalogSearchApi.components(itemId as string),
    enabled: Boolean(itemId),
  });
}

export function useCatalogPhotos(itemId: string) {
  const qc = useQueryClient();
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["catalog-item", itemId] });
    await qc.invalidateQueries({ queryKey: ["catalog-search"] });
  };
  const upload = useMutation({
    mutationFn: (v: { files: File[]; type: string }) =>
      catalogSearchApi.uploadPhotos(itemId, v.files, v.type),
    onSuccess: refresh,
  });
  const replace = useMutation({
    mutationFn: (images: ImageInput[]) => catalogSearchApi.replaceImages(itemId, images),
    onSuccess: refresh,
  });
  return { upload, replace };
}

export function useMirror() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["catalog-images", "status"],
    queryFn: catalogSearchApi.mirrorStatus,
    refetchInterval: (q) => (q.state.data?.job.running ? 3000 : false),
  });
  const failures = useQuery({
    queryKey: ["catalog-images", "failures"],
    queryFn: catalogSearchApi.mirrorFailures,
    enabled: (status.data?.failed ?? 0) > 0,
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["catalog-images"] });
  const start = useMutation({
    mutationFn: (retryFailed: boolean) => catalogSearchApi.mirrorStart(retryFailed),
    onSuccess: invalidate,
  });
  const stop = useMutation({ mutationFn: catalogSearchApi.mirrorStop, onSuccess: invalidate });
  return { status, failures, start, stop };
}
