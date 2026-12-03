import { useTranslation } from "react-i18next";
import { categoryGroup, categoryIcon, totalCount } from "../../lib/consumableCategories";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import type { ConsumableView } from "./ConsumableList";

export interface ConsumableFilterState {
  search: string;
  category: string;
  lowOnly: boolean;
}

interface ConsumablesToolbarProps {
  filters: ConsumableFilterState;
  categories: string[];
  /** Consumables per category; omitted counts are not shown. */
  counts?: Record<string, number>;
  view: ConsumableView;
  onFilters: (next: ConsumableFilterState) => void;
  onView: (view: ConsumableView) => void;
}

const VIEWS: ConsumableView[] = ["cards", "list"];

/** Search, category filter, low-stock toggle and card/list switch. */
export function ConsumablesToolbar({ filters, categories, counts = {}, view, onFilters, onView }: ConsumablesToolbarProps) {
  const { t } = useTranslation();
  const options = [
    {
      value: "",
      label: t("consumables.allCategoriesCount", { count: totalCount(counts) }),
    },
    ...categories.map((value) => ({
      value,
      label: `${categoryIcon(value)} ${t(`consumables.categories.${value}`, { defaultValue: value })} (${counts[value] ?? 0})`,
      group: t(`consumables.categoryGroups.${categoryGroup(value)}`),
    })),
  ];
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="min-w-[14rem] flex-1">
        <Input
          label={t("consumables.search")}
          type="search"
          value={filters.search}
          onChange={(e) => onFilters({ ...filters, search: e.target.value })}
        />
      </div>
      <div className="min-w-[12rem]">
        <Select
          label={t("consumables.category")}
          options={options}
          value={filters.category}
          onChange={(e) => onFilters({ ...filters, category: e.target.value })}
        />
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input
          type="checkbox"
          checked={filters.lowOnly}
          onChange={(e) => onFilters({ ...filters, lowOnly: e.target.checked })}
        />
        {t("consumables.lowOnly")}
      </label>
      <div role="group" aria-label={t("consumables.view")} className="flex gap-2">
        {VIEWS.map((option) => (
          <Button
            key={option}
            type="button"
            variant={view === option ? "primary" : "secondary"}
            aria-pressed={view === option}
            onClick={() => onView(option)}
          >
            {t(`consumables.views.${option}`)}
          </Button>
        ))}
      </div>
    </div>
  );
}
