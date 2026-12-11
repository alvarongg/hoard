import { isoName, sortByLabel } from "./isoNames";

/** ISO 3166-1 alpha-2 codes (officially assigned). */
export const ISO_3166_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS " +
  "BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE " +
  "EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM " +
  "HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC " +
  "LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA " +
  "NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO " +
  "TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

export interface CountryOption {
  code: string;
  label: string;
}

/** Localized, alphabetical countries; an unknown saved code is kept as an option. */
export function countryOptions(locale: string, current?: string): CountryOption[] {
  const options = ISO_3166_CODES.map((code) => ({ code, label: isoName("region", code, locale) }));
  const sorted = sortByLabel(options, locale);
  const code = current?.toUpperCase();
  if (code && !ISO_3166_CODES.includes(code)) sorted.unshift({ code, label: code });
  return sorted;
}

/**
 * Maps a legacy free-text value ("Japan", "japón") to its ISO code when exactly
 * one country matches in any supported locale; returns null otherwise.
 */
export function countryCodeFromName(text: string): string | null {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return null;
  if (wanted.length === 2 && ISO_3166_CODES.includes(wanted.toUpperCase())) {
    return wanted.toUpperCase();
  }
  const hits = new Set<string>();
  for (const locale of ["en", "es", "pt", "fr", "de"]) {
    for (const code of ISO_3166_CODES) {
      if (isoName("region", code, locale).toLowerCase() === wanted) hits.add(code);
    }
  }
  return hits.size === 1 ? ([...hits][0] ?? null) : null;
}
