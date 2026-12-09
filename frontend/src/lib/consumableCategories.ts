import {
  Archive,
  BatteryFull,
  Cable,
  Coins,
  FlaskConical,
  Lightbulb,
  Package,
  PlugZap,
  Plus,
  Printer,
  Settings,
  ShieldCheck,
  Sparkles,
  SprayCan,
  Tag,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type ConsumableCategoryGroup = "power" | "care" | "workshop" | "organization" | "other";

interface CategoryMeta {
  icon: LucideIcon;
  group: ConsumableCategoryGroup;
}

/** Built-in categories in display order. Keys are stored in the DB: never rename them. */
export const CATEGORY_META: Readonly<Record<string, CategoryMeta>> = {
  batteries: { icon: BatteryFull, group: "power" },
  rechargeable: { icon: PlugZap, group: "power" },
  button_cell: { icon: Coins, group: "power" },
  chargers: { icon: Cable, group: "power" },
  lighting: { icon: Lightbulb, group: "power" },
  cleaning: { icon: SprayCan, group: "care" },
  cloths: { icon: Sparkles, group: "care" },
  preservation: { icon: ShieldCheck, group: "care" },
  adhesives: { icon: FlaskConical, group: "care" },
  tools: { icon: Wrench, group: "workshop" },
  spare_parts: { icon: Settings, group: "workshop" },
  packaging: { icon: Package, group: "organization" },
  storage: { icon: Archive, group: "organization" },
  stationery: { icon: Tag, group: "organization" },
  printing: { icon: Printer, group: "organization" },
  other: { icon: Plus, group: "other" },
};

export const CATEGORY_GROUP_ORDER: readonly ConsumableCategoryGroup[] = [
  "power",
  "care",
  "workshop",
  "organization",
  "other",
];

const CUSTOM_ICON: LucideIcon = Tag;
/** Group key used for categories the user typed themselves. */
export const CUSTOM_GROUP: ConsumableCategoryGroup = "other";

export function categoryIcon(category: string): LucideIcon {
  return CATEGORY_META[category]?.icon ?? CUSTOM_ICON;
}

export function categoryGroup(category: string): ConsumableCategoryGroup {
  return CATEGORY_META[category]?.group ?? CUSTOM_GROUP;
}

/** Total number of consumables across every category. */
export function totalCount(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, value) => sum + value, 0);
}
