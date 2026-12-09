import { useTranslation } from "react-i18next";
import { categoryGroup, totalCount } from "../../lib/consumableCategories";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import type { ConsumableSort, ExpiryFilter } from "../../types/consumable";
import type { ConsumableView } from "./ConsumableList";

export interface ConsumableFilterState {
  search: string;
  category: string;
  lowOnly: boolean;
  expiry: ExpiryFilter;
  sort: ConsumableSort;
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
const EXPIRY_FILTERS: ExpiryFilter[] = ["", "expiring", "expired", "any"];
const SORTS: ConsumableSort[] = ["name", "expiry"];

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
      label: `${t(`consumables.categories.${value}`, { defaultValue: value })} (${counts[value] ?? 0})`,
      group: t(`consumables.categoryGroups.${categoryGroup(value)}`),
    })),
  ];
  return (
    <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap sm:gap-4">
      <div className="col-span-2 w-full sm:w-auto sm:min-w-[14rem] sm:flex-1">
        <Input
          label={t("consumables.search")}
          type="search"
          value={filters.search}
          onChange={(e) => onFilters({ ...filters, search: e.target.value })}
        />
      </div>
      <div className="col-span-2 w-full sm:w-auto sm:min-w-[12rem]">
        <Select
          label={t("consumables.category")}
          options={options}
          value={filters.category}
          onChange={(e) => onFilters({ ...filters, category: e.target.value })}
        />
      </div>
      <div className="w-full min-w-0 sm:w-auto sm:min-w-[10rem]">
        <Select
          label={t("consumables.expiryFilter")}
          options={EXPIRY_FILTERS.map((value) => ({ value, label: t(`consumables.expiryFilters.${value || "all"}`) }))}
          value={filters.expiry}
          onChange={(e) => onFilters({ ...filters, expiry: e.target.value as ExpiryFilter })}
        />
      </div>
      <div className="w-full min-w-0 sm:w-auto sm:min-w-[10rem]">
        <Select
          label={t("consumables.sortBy")}
          options={SORTS.map((value) => ({ value, label: t(`consumables.sorts.${value}`) }))}
          value={filters.sort}
          onChange={(e) => onFilters({ ...filters, sort: e.target.value as ConsumableSort })}
        />
      </div>
      <label className="col-span-2 flex items-center gap-2 pb-2 text-sm sm:col-span-1">
        <input
          type="checkbox"
          checked={filters.lowOnly}
          onChange={(e) => onFilters({ ...filters, lowOnly: e.target.checked })}
        />
        {t("consumables.lowOnly")}
      </label>
      <div role="group" aria-label={t("consumables.view")} className="col-span-2 flex gap-2 sm:col-span-1">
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
