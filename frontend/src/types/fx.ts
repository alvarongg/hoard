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

export interface FxSettings {
  rateType: FxRateType;
  side: FxSide;
  display: FxDisplay;
}

export interface FxLatestRate {
  buy: number | null;
  sell: number | null;
  date: string;
}

export interface FxLatest {
  settings: FxSettings;
  rates: Partial<Record<FxRateType, FxLatestRate>>;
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
