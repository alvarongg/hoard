import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { priceChartingUrlApi } from "../services/globalPriceApi";
import type { PriceChartingTargetKind } from "../types/globalPrice";

const REFRESH_MS = 15000;

/** Effective PriceCharting URL of an item plus the mutation that corrects it. */
export function usePriceChartingUrl(kind: PriceChartingTargetKind, id: string | undefined) {
  const queryClient = useQueryClient();
  const key = ["pricecharting-url", kind, id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => priceChartingUrlApi.get(kind, id as string),
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data?.state === "pending" ? REFRESH_MS : false),
  });
  const save = useMutation({
    mutationFn: (url: string | null) => priceChartingUrlApi.set(kind, id as string, url),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      void queryClient.invalidateQueries({ queryKey: ["global-price"] });
    },
  });
  return { ...query, save };
}
