import { isoName, sortByLabel } from "./isoNames";

/** ISO 4217 codes accepted by the backend (mirror of backend/core/currencies.py). */
export const ISO_4217_CODES: readonly string[] = (
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN " +
  "BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP " +
  "GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS " +
  "KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR " +
  "MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF " +
  "SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD " +
  "TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL"
).split(" ");

/** Currencies the app uses day to day, shown first after the base/display ones. */
export const COMMON_CURRENCIES: readonly string[] = [
  "ARS", "USD", "EUR", "JPY", "GBP", "BRL", "MXN", "CLP", "UYU",
];

export interface CurrencyOption {
  code: string;
  /** Localized currency name. */
  name: string;
  /** Local symbol (e.g. "US$", "€"). */
  symbol: string;
  /** "USD -- US Dollar". */
  label: string;
}

export function currencySymbol(code: string, locale: string): string {
  try {
    const parts = new Intl.NumberFormat(locale, { style: "currency", currency: code })
      .formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? code;
  } catch {
    return code;
  }
}

export function currencyOption(code: string, locale: string): CurrencyOption {
  const name = isoName("currency", code, locale);
  return { code, name, symbol: currencySymbol(code, locale), label: `${code} -- ${name}` };
}

/**
 * Habitual (base, display, extra and the app defaults, in that order) and the
 * rest alphabetically. A saved code outside ISO 4217 is returned as current so
 * existing data is never hidden.
 */
export function currencyGroups(
  locale: string,
  options: { priority?: readonly string[]; current?: string } = {},
): { common: CurrencyOption[]; others: CurrencyOption[] } {
  const wanted = [...(options.priority ?? []), ...COMMON_CURRENCIES]
    .map((c) => c.toUpperCase())
    .filter(Boolean);
  const current = options.current?.toUpperCase();
  if (current) wanted.unshift(current);
  const commonCodes = [...new Set(wanted)].filter(
    (c) => ISO_4217_CODES.includes(c) || c === current,
  );
  const common = commonCodes.map((c) => currencyOption(c, locale));
  const rest = ISO_4217_CODES.filter((c) => !commonCodes.includes(c)).map((c) =>
    currencyOption(c, locale),
  );
  return { common, others: sortByLabel(rest, locale) };
}
