import { useTranslation } from "react-i18next";
import { CategoryIcon } from "./CategoryIcon";
import { Badge } from "../ui/Badge";

/** Category chip: translated for the built-in categories, raw text for custom ones. */
export function CategoryBadge({ category }: { category: string }) {
  const { t } = useTranslation();
  return (
    <Badge
      tone="neutral"
      icon={<CategoryIcon category={category} />}
      label={t(`consumables.categories.${category}`, { defaultValue: category })}
    />
  );
}
