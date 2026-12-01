import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { fxApi } from "../services/fxApi";
import { convertAmount, type Converted } from "../lib/money";
import type { FxDisplay, FxPoint, FxSettings } from "../types/fx";

const DISPLAY_KEY = "hoard.fx.display";
const SERIES_DAYS = 2200;

export interface FxContextValue {
  ready: boolean;
  settings: FxSettings;
  /** Effective display mode (personal override, else the server default). */
  display: FxDisplay;
  setDisplay: (display: FxDisplay | null) => void;
  series: FxPoint[];
  /** Latest rate (ARS per USD) of the configured type, or null. */
  latestRate: number | null;
  convert: (amount: number, currency: string, date?: string) => Converted;
}

const DEFAULT_SETTINGS: FxSettings = {
  rateType: "blue",
  side: "sell",
  display: "both",
  baseCurrency: "USD",
  onlineProvider: "off",
};

const FxContext = createContext<FxContextValue>({
  ready: false,
  settings: DEFAULT_SETTINGS,
  display: "both",
  setDisplay: () => undefined,
  series: [],
  latestRate: null,
  convert: () => ({ usd: null, ars: null, rate: null }),
});

function readOverride(): FxDisplay | null {
  try {
    const v = localStorage.getItem(DISPLAY_KEY);
    return v === "usd" || v === "ars" || v === "both" ? v : null;
  } catch {
    return null;
  }
}

export function FxProvider({ children }: { children: ReactNode }) {
  const [override, setOverride] = useState<FxDisplay | null>(readOverride);

  const latest = useQuery({
    queryKey: ["fx", "latest"],
    queryFn: fxApi.latest,
    staleTime: 10 * 60 * 1000,
  });
  const settings = latest.data?.settings ?? DEFAULT_SETTINGS;

  const seriesQuery = useQuery({
    queryKey: ["fx", "series", settings.rateType],
    queryFn: () => fxApi.series(settings.rateType, SERIES_DAYS),
    enabled: latest.isSuccess,
    staleTime: 60 * 60 * 1000,
  });
  const series = useMemo(() => seriesQuery.data ?? [], [seriesQuery.data]);

  const setDisplay = useCallback((display: FxDisplay | null) => {
    setOverride(display);
    try {
      if (display) localStorage.setItem(DISPLAY_KEY, display);
      else localStorage.removeItem(DISPLAY_KEY);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const convert = useCallback(
    (amount: number, currency: string, date?: string) =>
      convertAmount(
        amount,
        currency,
        date ?? new Date().toISOString().slice(0, 10),
        series,
        settings.side,
      ),
    [series, settings.side],
  );

  const latestRate = useMemo(() => {
    const r = latest.data?.rates[settings.rateType];
    return (settings.side === "sell" ? r?.sell : r?.buy) ?? null;
  }, [latest.data, settings.rateType, settings.side]);

  const value = useMemo<FxContextValue>(
    () => ({
      ready: latest.isSuccess && series.length > 0,
      settings,
      display: override ?? settings.display,
      setDisplay,
      series,
      latestRate,
      convert,
    }),
    [latest.isSuccess, series, settings, override, setDisplay, latestRate, convert],
  );
  return <FxContext.Provider value={value}>{children}</FxContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFx(): FxContextValue {
  return useContext(FxContext);
}
