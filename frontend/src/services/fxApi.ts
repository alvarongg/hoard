import { fetchApi } from "./api";
import type {
  FxLatest,
  FxManualRate,
  FxManualRateInput,
  FxPoint,
  FxRateType,
  FxSettings,
} from "../types/fx";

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
        base_currency: data.baseCurrency,
        online_provider: data.onlineProvider,
        dollar_sign_currency: data.dollarSignCurrency,
      }),
    }),

  listManual: (): Promise<FxManualRate[]> => fetchApi<FxManualRate[]>("/fx/manual"),

  addManual: (data: FxManualRateInput): Promise<FxManualRate> =>
    fetchApi<FxManualRate>("/fx/manual", {
      method: "POST",
      body: JSON.stringify({
        rate_date: data.rateDate,
        base: data.base,
        quote: data.quote,
        rate: data.rate,
        source: data.source || null,
      }),
    }),

  deleteManual: (id: string): Promise<void> =>
    fetchApi<void>(`/fx/manual/${id}`, { method: "DELETE" }),

  refresh: (backfill = false): Promise<{ updated: number; backfilled: number }> =>
    fetchApi(`/fx/refresh?backfill=${backfill}`, { method: "POST" }),
};
