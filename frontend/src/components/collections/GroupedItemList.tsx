/**
 * Grouped item list component.
 *
 * Displays collection items grouped by main/sub category with item counts.
 */

import { useTranslation } from "react-i18next";
import type { CollectionItemGroup } from "../../types/collection";

interface GroupedItemListProps {
  groups: CollectionItemGroup[];
  onEditItem?: (itemId: string) => void;
}

export function GroupedItemList({ groups }: GroupedItemListProps) {
  const { t } = useTranslation();

  if (groups.length === 0) {
    return (
      <p className="text-sm text-content-muted">
        {t("collections.grouped.empty")}
      </p>
    );
  }

  return (
    <section
      aria-labelledby="grouped-items-heading"
      className="rounded-lg border border-border bg-surface p-4"
    >
      <h3
        id="grouped-items-heading"
        className="mb-4 text-lg font-semibold text-content"
      >
        {t("collections.grouped.title")}
      </h3>

      <ul className="space-y-2" role="list">
        {groups.map((group, index) => (
          <li
            key={`${group.mainCategoryId ?? "none"}-${group.subCategoryId ?? "none"}-${index}`}
            className="flex items-center justify-between rounded-md bg-surface-muted px-3 py-2"
          >
            <div className="flex flex-col">
              <span className="font-medium text-content">
                {group.mainCategoryName ?? t("collections.grouped.uncategorized")}
              </span>
              {group.subCategoryName && (
                <span className="text-sm text-content-muted">
                  {group.subCategoryName}
                </span>
              )}
            </div>
            <span className="text-sm font-medium text-content-muted">
              {t("collections.grouped.itemCount", { count: group.itemCount })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
