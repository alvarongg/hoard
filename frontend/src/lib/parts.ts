import type { TFunction } from "i18next";
import { CONDITION_OPTIONS } from "./conditions";
import type { CollectionItem, ItemCondition, PartsSummaryCode } from "../types/item";

export const CONDITIONS: ItemCondition[] = CONDITION_OPTIONS.map(
  (o) => o.value as ItemCondition,
);

export const CONDITION_KEYS: Record<ItemCondition, string> = {
  sealed: "items.sealed",
  mint: "items.mint",
  near_mint: "items.nearMint",
  excellent: "items.excellent",
  good: "items.good",
  fair: "items.fair",
  poor: "items.poor",
};

export const SUMMARY_KEYS: Record<PartsSummaryCode, string> = {
  sealed: "parts.summary.sealed",
  cib: "parts.summary.cib",
  complete_no_manual: "parts.summary.completeNoManual",
  box_only: "parts.summary.boxOnly",
  manual_only: "parts.summary.manualOnly",
  loose: "parts.summary.loose",
  custom: "parts.summary.custom",
};

/** Localised name of a standard part key (falls back to the key). */
export function partName(t: TFunction, key: string, fallback?: string | null): string {
  return t(`parts.names.${key}`, { defaultValue: fallback || key });
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Solo cartucho" / "Cartucho y caja": what a copy holds, from its present parts. */
export function heldLabel(t: TFunction, lang: string, held: string[]): string {
  const names = held.map((k) => partName(t, k).toLowerCase());
  if (names.length === 0) return t("parts.nothing");
  if (names.length === 1) return t("parts.only", { part: names[0] });
  let list: string;
  try {
    list = new (Intl as unknown as { ListFormat: new (l: string, o: object) => { format(v: string[]): string } }).ListFormat(
      lang,
      { style: "long", type: "conjunction" },
    ).format(names);
  } catch {
    list = names.join(", ");
  }
  return sentence(list);
}

/** Parts the owner wants to upgrade, as "Caja → Bueno". */
export function improveLabel(t: TFunction, item: Pick<CollectionItem, "improveParts">): string {
  return (item.improveParts ?? [])
    .map((p) =>
      p.targetCondition
        ? `${partName(t, p.key)} → ${t(CONDITION_KEYS[p.targetCondition])}`
        : partName(t, p.key),
    )
    .join(", ");
}
