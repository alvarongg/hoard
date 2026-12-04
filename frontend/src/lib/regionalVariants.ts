import type { RegionalVariant } from "../types/catalogSearch";

export interface VariantGroup {
  /** Representative variant (the current one when the group holds it). */
  variant: RegionalVariant;
  /** How many identical variants this group stands for. */
  count: number;
  label: string;
}

const IDENTITY_FIELDS: ReadonlyArray<keyof RegionalVariant> = [
  "region",
  "country",
  "language",
  "releaseDate",
  "barcode",
  "sku",
  "publisher",
  "pricechartingUrl",
];

const baseLabel = (v: RegionalVariant): string =>
  [v.region, v.country, v.language].filter(Boolean).join(" · ");

/** Extra hints (year, SKU, barcode, publisher) used to tell same-region variants apart. */
function extras(v: RegionalVariant): string[] {
  const year = v.releaseDate ? v.releaseDate.slice(0, 4) : null;
  return [year, v.sku, v.barcode, v.publisher].filter((x): x is string => !!x);
}

const signature = (v: RegionalVariant): string =>
  IDENTITY_FIELDS.map((f) => String(v[f] ?? "")).join("|");

/**
 * Groups variants that are identical in every compared field (shown once with a
 * counter) and gives each remaining group a distinguishing label.
 */
export function groupRegionalVariants(variants: RegionalVariant[]): VariantGroup[] {
  const bySignature = new Map<string, RegionalVariant[]>();
  for (const v of variants) {
    const key = signature(v);
    bySignature.set(key, [...(bySignature.get(key) ?? []), v]);
  }
  const groups = [...bySignature.values()].flatMap((members) => {
    const variant = members.find((m) => m.isCurrent) ?? members[0];
    return variant ? [{ variant, count: members.length }] : [];
  });
  const collisions = new Map<string, number>();
  for (const g of groups) {
    const base = baseLabel(g.variant) || g.variant.title;
    collisions.set(base, (collisions.get(base) ?? 0) + 1);
  }
  return groups.map((g) => {
    const base = baseLabel(g.variant) || g.variant.title;
    const hints = (collisions.get(base) ?? 0) > 1 ? extras(g.variant) : [];
    return { ...g, label: [base, ...hints].join(" · ") };
  });
}
