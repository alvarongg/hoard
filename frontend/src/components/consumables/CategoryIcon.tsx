import { createElement } from "react";
import { categoryIcon } from "../../lib/consumableCategories";

/** Decorative SVG icon of a consumable category; the category name is always shown as text. */
export function CategoryIcon({ category, className = "h-3.5 w-3.5" }: { category: string; className?: string }) {
  return createElement(categoryIcon(category), { className, "aria-hidden": true });
}
