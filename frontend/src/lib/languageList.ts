import { ISO_639_CODES } from "./languages";

/** Separator of the catalog's stored language list ('En,Fr,De'). */
export const LANGUAGE_LIST_SEPARATOR = ",";

/** Title-cased catalog form of an ISO 639-1 code ('en' -> 'En'). */
export function toCatalogCode(code: string): string {
  const lower = code.trim().toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export interface ParsedLanguages {
  /** Valid ISO 639-1 codes, lowercase, in stored order and without duplicates. */
  codes: string[];
  /** Values that are not ISO 639-1 codes (e.g. 'English'); kept visible. */
  unknown: string[];
}

/** Reads 'En,Fr,De', 'es' or 'en, fr' tolerating case and spaces. */
export function parseLanguages(value: string | null | undefined): ParsedLanguages {
  const parts = (value ?? "").split(/[,;/]/).map((t) => t.trim()).filter(Boolean);
  const codes: string[] = [];
  const unknown: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (ISO_639_CODES.includes(lower)) {
      if (!codes.includes(lower)) codes.push(lower);
    } else if (!unknown.includes(part)) {
      unknown.push(part);
    }
  }
  return { codes, unknown };
}

/** Stored format of the catalog: title-cased codes joined by commas ('En,Fr,De'). */
export function formatLanguages(codes: readonly string[]): string {
  return codes.map(toCatalogCode).join(LANGUAGE_LIST_SEPARATOR);
}
