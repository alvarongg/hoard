import type { CatalogSearchCard, RegionalVariant } from "../types/catalogSearch";

/** One catalog item that is a regional/language variant or another edition. */
export interface VariantEntry {
  id: string;
  catalogId: string | null;
  isCurrent: boolean;
  title: string;
  region: string | null;
  country: string | null;
  language: string | null;
  year: number | null;
  /** Barcode (EAN/UPC) or, failing that, the SKU. */
  code: string | null;
  variation: string | null;
  platform: string | null;
  coverUrl: string | null;
  coverLocalUrl: string | null;
  /** True when the entry comes from the related-editions group (not the regional one). */
  fromGroup: boolean;
}

export interface VariantGroup {
  key: string;
  label: string;
  /** Items represented (each counted once). */
  count: number;
  members: VariantEntry[];
  /** Entry shown for the group: the current one if present, else the first. */
  representative: VariantEntry;
  /** Cover of the first member that has one. */
  coverEntry: VariantEntry | null;
  hasCurrent: boolean;
}

const yearOf = (date: string | null): number | null => {
  const year = date ? Number(date.slice(0, 4)) : NaN;
  return Number.isFinite(year) ? year : null;
};

/** Merges both variant sources by item id so every item is counted exactly once. */
export function mergeVariants(
  regional: RegionalVariant[],
  related: CatalogSearchCard[],
  currentId: string,
): VariantEntry[] {
  const byId = new Map<string, VariantEntry>();
  for (const v of regional) {
    byId.set(v.id, {
      id: v.id, catalogId: null, isCurrent: v.id === currentId || v.isCurrent,
      title: v.title, region: v.region, country: v.country, language: v.language,
      year: yearOf(v.releaseDate), code: v.barcode ?? v.sku, variation: null, platform: null,
      coverUrl: v.coverImageUrl, coverLocalUrl: null, fromGroup: false,
    });
  }
  for (const c of related) {
    const prev = byId.get(c.id);
    byId.set(c.id, {
      id: c.id, catalogId: c.catalogId, isCurrent: c.id === currentId || prev?.isCurrent === true,
      title: c.title, region: c.region ?? prev?.region ?? null,
      country: c.country ?? prev?.country ?? null, language: c.language ?? prev?.language ?? null,
      year: c.releaseYear ?? prev?.year ?? null, code: prev?.code ?? null,
      variation: c.variation, platform: c.platform,
      coverUrl: c.coverUrl ?? prev?.coverUrl ?? null, coverLocalUrl: c.coverLocalUrl,
      fromGroup: true,
    });
  }
  return [...byId.values()];
}

const baseLabel = (v: VariantEntry): string =>
  [v.region, v.country, v.language].filter(Boolean).join(" · ");

const groupKey = (v: VariantEntry): string =>
  [v.region, v.country, v.language, v.year, v.variation, v.platform, v.code].join("|");

/** Groups identical entries (counted ×N) and tells same-region groups apart. */
export function groupVariants(entries: VariantEntry[]): VariantGroup[] {
  const byKey = new Map<string, VariantEntry[]>();
  for (const e of entries) byKey.set(groupKey(e), [...(byKey.get(groupKey(e)) ?? []), e]);
  const drafts = [...byKey.entries()].flatMap(([key, members]) => {
    const representative = members.find((m) => m.isCurrent) ?? members[0];
    if (!representative) return [];
    return [{
      key, members, representative, count: members.length,
      coverEntry: members.find((m) => m.coverLocalUrl || m.coverUrl) ?? null,
      hasCurrent: members.some((m) => m.isCurrent),
    }];
  });
  const seen = new Map<string, number>();
  const base = (g: { representative: VariantEntry }) => baseLabel(g.representative) || g.representative.title;
  for (const g of drafts) seen.set(base(g), (seen.get(base(g)) ?? 0) + 1);
  return drafts.map((g) => {
    const r = g.representative;
    const hints = (seen.get(base(g)) ?? 0) > 1 ? [r.year, r.variation, r.code] : [];
    return { ...g, label: [base(g), ...hints.filter((h) => h !== null && h !== "")].join(" · ") };
  });
}

export interface VisibleColumns {
  language: boolean;
  year: boolean;
  code: boolean;
}

/** Optional table columns that have data in at least one row (empty ones are hidden). */
export function visibleColumns(groups: VariantGroup[]): VisibleColumns {
  const reps = groups.map((g) => g.representative);
  return {
    language: reps.some((r) => Boolean(r.language || r.country)),
    year: reps.some((r) => r.year !== null),
    code: reps.some((r) => Boolean(r.code)),
  };
}
