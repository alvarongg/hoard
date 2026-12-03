export type ConsumableCategoryGroup = "power" | "care" | "workshop" | "organization" | "other";

interface CategoryMeta {
  icon: string;
  group: ConsumableCategoryGroup;
}

/** Built-in categories in display order. Keys are stored in the DB: never rename them. */
export const CATEGORY_META: Readonly<Record<string, CategoryMeta>> = {
  batteries: { icon: "🔋", group: "power" },
  rechargeable: { icon: "🔌", group: "power" },
  button_cell: { icon: "🪙", group: "power" },
  chargers: { icon: "🔗", group: "power" },
  lighting: { icon: "💡", group: "power" },
  cleaning: { icon: "🧴", group: "care" },
  cloths: { icon: "🧽", group: "care" },
  preservation: { icon: "🛡️", group: "care" },
  adhesives: { icon: "🧪", group: "care" },
  tools: { icon: "🪛", group: "workshop" },
  spare_parts: { icon: "⚙️", group: "workshop" },
  packaging: { icon: "📦", group: "organization" },
  storage: { icon: "🗄️", group: "organization" },
  stationery: { icon: "🏷️", group: "organization" },
  printing: { icon: "🖨️", group: "organization" },
  other: { icon: "➕", group: "other" },
};

export const CATEGORY_GROUP_ORDER: readonly ConsumableCategoryGroup[] = [
  "power",
  "care",
  "workshop",
  "organization",
  "other",
];

const CUSTOM_ICON = "🏷️";
/** Group key used for categories the user typed themselves. */
export const CUSTOM_GROUP: ConsumableCategoryGroup = "other";

export function categoryIcon(category: string): string {
  return CATEGORY_META[category]?.icon ?? CUSTOM_ICON;
}

export function categoryGroup(category: string): ConsumableCategoryGroup {
  return CATEGORY_META[category]?.group ?? CUSTOM_GROUP;
}

/** Total number of consumables across every category. */
export function totalCount(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, value) => sum + value, 0);
}
