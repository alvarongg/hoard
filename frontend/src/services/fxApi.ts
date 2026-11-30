import { fetchApi } from "./api";
import type { FxLatest, FxPoint, FxRateType, FxSettings } from "../types/fx";

export const fxApi = {
  latest: (): Promise<FxLatest> => fetchApi<FxLatest>("/fx/latest"),

  series: (rateType: FxRateType, days: number): Promise<FxPoint[]> =>
    fetchApi<FxPoint[]>(`/fx/series?rate_type=${rateType}&days=${days}`),

  updateSettings: (data: Partial<FxSettings>): Promise<FxSettings> =>
    fetchApi<FxSettings>("/fx/settings", {
      method: "PUT",
      body: JSON.stringify({
        rate_type: data.rateType,
        side: data.side,
        display: data.display,
      }),
    }),

  refresh: (backfill = false): Promise<{ updated: number; backfilled: number }> =>
    fetchApi(`/fx/refresh?backfill=${backfill}`, { method: "POST" }),
};
