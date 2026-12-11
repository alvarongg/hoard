/** Localized names for ISO codes through Intl.DisplayNames (no network, no data files). */

export type IsoKind = "currency" | "region" | "language";

const cache = new Map<string, Intl.DisplayNames | null>();

function displayNames(kind: IsoKind, locale: string): Intl.DisplayNames | null {
  const key = `${kind}:${locale}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  try {
    const names = new Intl.DisplayNames([locale], { type: kind });
    cache.set(key, names);
    return names;
  } catch {
    cache.set(key, null);
    return null;
  }
}

/** Localized name of a code; falls back to the code itself when unknown. */
export function isoName(kind: IsoKind, code: string, locale: string): string {
  try {
    return displayNames(kind, locale)?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Sorts [code, label] pairs alphabetically by label in the given locale. */
export function sortByLabel<T extends { label: string }>(items: T[], locale: string): T[] {
  return [...items].sort((a, b) => a.label.localeCompare(b.label, locale));
}
