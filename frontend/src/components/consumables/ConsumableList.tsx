import { CardGrid, CardItem, RowItem, RowList } from "../motion";
import type { Consumable } from "../../types/consumable";
import { ConsumableCard, type ConsumableActions } from "./ConsumableCard";
import { ConsumableRow } from "./ConsumableRow";

export type ConsumableView = "cards" | "list";

interface ConsumableListProps extends ConsumableActions {
  items: Consumable[];
  view: ConsumableView;
  label: string;
}

/** Full-width responsive grid of equal-height cards, or a one-line-per-item list. */
export function ConsumableList({ items, view, label, ...actions }: ConsumableListProps) {
  if (view === "list") {
    return (
      <ul aria-label={label} className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
        <RowList count={items.length}>
          {items.map((consumable, index) => (
            <RowItem key={consumable.id} index={index} count={items.length}>
              <ConsumableRow consumable={consumable} {...actions} />
            </RowItem>
          ))}
        </RowList>
      </ul>
    );
  }
  return (
    <ul
      aria-label={label}
      className="grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
    >
      <CardGrid count={items.length}>
        {items.map((consumable, index) => (
          <CardItem key={consumable.id} as="li" index={index} count={items.length} lift={false} className="h-full">
            <ConsumableCard consumable={consumable} {...actions} />
          </CardItem>
        ))}
      </CardGrid>
    </ul>
  );
}
