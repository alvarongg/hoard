import type { PriceImportField, PriceImportMapping } from "../types/priceImport";

const DELIMITERS = [",", ";", "\t", "|"] as const;

/** Guess the field of each column from its header name. */
const HINTS: Record<PriceImportField, RegExp> = {
  price: /^(price|precio|valor|amount|monto)$/i,
  itemId: /^(item[_ ]?id|catalog[_ ]?item[_ ]?id|id)$/i,
  ean: /^ean(13)?$/i,
  upc: /^upc$/i,
  sku: /^sku$/i,
  isbn: /^isbn$/i,
  name: /^(name|title|nombre|titulo|título)$/i,
  currency: /^(currency|moneda|cur)$/i,
  condition: /^(condition|condicion|condición|estado)$/i,
  priceDate: /^(date|fecha|price[_ ]?date)$/i,
  isComplete: /^(complete|is[_ ]?complete|completo)$/i,
  source: /^(source|fuente|shop|tienda)$/i,
  region: /^(region|región)$/i,
  notes: /^(notes|notas|note)$/i,
};

function splitHeader(line: string): string[] {
  const delimiter =
    DELIMITERS.map((d) => ({ d, n: line.split(d).length })).sort((a, b) => b.n - a.n)[0]?.d ?? ",";
  return line
    .split(delimiter)
    .map((c) => c.trim().replace(/^"(.*)"$/, "$1"))
    .filter((c) => c.length > 0);
}

/** Column names of a CSV (header line) or JSON (keys of the objects) file text. */
export function readColumns(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.trimStart()[0];
  if (first === "[" || first === "{") {
    try {
      const data: unknown = JSON.parse(clean);
      const list = Array.isArray(data)
        ? data
        : Object.values(data as Record<string, unknown>).find(Array.isArray);
      const keys = new Set<string>();
      for (const row of (list as unknown[] | undefined) ?? []) {
        if (typeof row === "object" && row !== null) Object.keys(row).forEach((k) => keys.add(k));
      }
      return [...keys];
    } catch {
      return [];
    }
  }
  const line = clean.split(/\r?\n/).find((l) => l.trim().length > 0);
  return line ? splitHeader(line) : [];
}

/** Pre-fill the mapping from header names; one column per field, first match wins. */
export function guessMapping(columns: string[]): PriceImportMapping {
  const mapping: PriceImportMapping = {};
  for (const field of Object.keys(HINTS) as PriceImportField[]) {
    const column = columns.find((c) => HINTS[field].test(c));
    if (column) mapping[field] = column;
  }
  return mapping;
}

export const MATCH_FIELDS: PriceImportField[] = ["itemId", "ean", "upc", "sku", "isbn", "name"];

/** True when the mapping has a price and at least one way to find the item. */
export function isMappingComplete(mapping: PriceImportMapping): boolean {
  return Boolean(mapping.price) && MATCH_FIELDS.some((f) => Boolean(mapping[f]));
}
