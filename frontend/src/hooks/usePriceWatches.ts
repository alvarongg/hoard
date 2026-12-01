import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { priceWatchApi } from "../services/priceWatchApi";
import type { WatchEditPatch } from "../types/priceWatch";

const KEY = ["price-watches"] as const;

export function usePriceWatches(wishlistItemId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: KEY });

  const list = useQuery({
    queryKey: [...KEY, "item", wishlistItemId],
    queryFn: () => priceWatchApi.list(wishlistItemId),
    // The extension updates readings in the background; keep the view fresh.
    refetchInterval: 60_000,
  });
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      priceWatchApi.update(id, { enabled }),
    onSuccess: invalidate,
  });
  const edit = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: WatchEditPatch }) =>
      priceWatchApi.update(id, patch),
    onSuccess: invalidate,
  });
  const check = useMutation({
    mutationFn: (id: string) => priceWatchApi.requestCheck(id),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => priceWatchApi.remove(id),
    onSuccess: invalidate,
  });
  return { list, toggle, edit, check, remove };
}

export function usePriceWatchDetail(id: string | null) {
  const observations = useQuery({
    queryKey: [...KEY, "obs", id],
    queryFn: () => priceWatchApi.observations(id as string),
    enabled: !!id,
  });
  const analysis = useQuery({
    queryKey: [...KEY, "analysis", id],
    queryFn: () => priceWatchApi.analysis(id as string),
    enabled: !!id,
  });
  const daily = useQuery({
    queryKey: [...KEY, "daily", id],
    queryFn: () => priceWatchApi.daily(id as string),
    enabled: !!id,
  });
  return { observations, analysis, daily };
}

export function useWatchConfigHistory(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "config-history", id],
    queryFn: () => priceWatchApi.configHistory(id as string),
    enabled: !!id,
  });
}

/** Heartbeat of the browser extension (last time it called the API). */
export function useExtensionStatus() {
  return useQuery({
    queryKey: [...KEY, "extension-status"],
    queryFn: priceWatchApi.extensionStatus,
    refetchInterval: 60_000,
  });
}
