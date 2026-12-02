export type FxRateType =
  | "oficial"
  | "blue"
  | "bolsa"
  | "contadoconliqui"
  | "mayorista"
  | "tarjeta"
  | "cripto";

export type FxSide = "buy" | "sell";
export type FxDisplay = "usd" | "ars" | "both";

export type FxProvider = "off" | "dolarapi";

export interface FxSettings {
  rateType: FxRateType;
  side: FxSide;
  display: FxDisplay;
  /** Currency totals are expressed in (ISO 4217). */
  baseCurrency: string;
  /** Opt-in online source; "off" by default. */
  onlineProvider: FxProvider;
  /** Currency a bare "$" in a shop price stands for ("" = automatic). */
  dollarSignCurrency?: string;
}

export interface FxManualRate {
  id: string;
  rateDate: string;
  base: string;
  quote: string;
  rate: string;
  source: string | null;
}

export interface FxManualRateInput {
  rateDate: string;
  base: string;
  quote: string;
  rate: string;
  source?: string;
}

export interface FxLatestRate {
  buy: number | null;
  sell: number | null;
  date: string;
}

export interface FxLatest {
  settings: FxSettings;
  rates: Partial<Record<FxRateType, FxLatestRate>>;
  currencies?: string[];
  /** Server runs with OFFLINE_MODE: online sources are blocked. */
  offline?: boolean;
}

export interface FxPoint {
  date: string;
  buy: number | null;
  sell: number | null;
}

export const FX_RATE_TYPES: FxRateType[] = [
  "oficial",
  "blue",
  "bolsa",
  "contadoconliqui",
  "mayorista",
  "tarjeta",
  "cripto",
];
