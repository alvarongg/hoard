/**
 * Canonical region vocabulary: the codes the imported catalog already uses.
 * Mirrors backend/core/regions.py (a parity test keeps both in sync).
 */
export const CANONICAL_REGIONS: readonly string[] = [
  "NA", "PAL", "JP", "KR", "TW", "CN", "ASIA", "BR", "RU", "WORLD",
];

/** Legacy values of the old copy form, mapped on read and on save. */
export const LEGACY_REGION_ALIASES: Readonly<Record<string, string>> = {
  "NTSC-U": "NA",
  "NTSC-J": "JP",
  "NTSC-K": "KR",
  "NTSC-C": "CN",
  "REGION FREE": "WORLD",
  "REGION-FREE": "WORLD",
};

export const REGION_SEPARATOR = "/";

/** Region code -> i18n key of its readable name. */
export const regionLabelKey = (code: string): string => `regions.${code}`;

function tokenToCode(part: string): string | null {
  const key = part.trim().toUpperCase();
  if (CANONICAL_REGIONS.includes(key)) return key;
  return LEGACY_REGION_ALIASES[key] ?? null;
}

export interface ParsedRegion {
  /** Known codes in canonical order. */
  codes: string[];
  /** Values outside the vocabulary, kept so legacy data is never lost on display. */
  unknown: string[];
}

/** Splits a stored value ('NA/PAL', 'NTSC-U', 'PAL, JP') into known and unknown parts. */
export function parseRegion(value: string | null | undefined): ParsedRegion {
  const parts = (value ?? "").split(/[/,;]/).map((t) => t.trim()).filter(Boolean);
  const known = new Set<string>();
  const unknown: string[] = [];
  for (const part of parts) {
    const code = tokenToCode(part);
    if (code) known.add(code);
    else if (!unknown.includes(part)) unknown.push(part);
  }
  return { codes: CANONICAL_REGIONS.filter((c) => known.has(c)), unknown };
}

/** Joins codes in canonical order ('PAL','NA' -> 'NA/PAL'); empty -> ''. */
export function joinRegions(codes: readonly string[]): string {
  return CANONICAL_REGIONS.filter((c) => codes.includes(c)).join(REGION_SEPARATOR);
}

/** Canonical form of a stored value; unknown parts are kept after the known ones. */
export function normalizeRegion(value: string | null | undefined): string {
  const { codes, unknown } = parseRegion(value);
  return [...codes, ...unknown].join(REGION_SEPARATOR);
}
