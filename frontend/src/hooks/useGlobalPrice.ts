import { useQuery } from "@tanstack/react-query";
import { globalPriceApi } from "../services/globalPriceApi";

/** PriceCharting "precio global" of a catalog item (read model; never fetched by the server). */
export function useGlobalPrice(catalogItemId: string | undefined) {
  return useQuery({
    queryKey: ["global-price", catalogItemId],
    queryFn: () => globalPriceApi.get(catalogItemId as string),
    enabled: Boolean(catalogItemId),
    refetchInterval: (q) => (q.state.data?.state === "pending" ? 15000 : false),
  });
}
