import { Link } from "react-router-dom";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import type { LocationItem } from "../../types/location";

interface LocationItemsTableProps {
  items: LocationItem[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
}

export function LocationItemsTable({
  items,
  selected,
  onToggle,
  onToggleAll,
}: LocationItemsTableProps) {
  const { t } = useTranslation();
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t("locations.itemsTable")}</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="w-10 py-2">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => onToggleAll(e.target.checked)}
                aria-label={t("locations.selectAll")}
              />
            </th>
            <th scope="col">{t("locations.item")}</th>
            <th scope="col">{t("locations.condition")}</th>
            <th scope="col">{t("locations.where")}</th>
          </tr>
        </thead>
        <tbody>
          <RowList count={items.length}>
{items.map((item, index) => (
            <RowItem as="tr" key={item.id} index={index} count={items.length} className="hoard-row border-b border-border/50">
              <td className="py-2">
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => onToggle(item.id)}
                  aria-label={t("locations.select", { title: item.title })}
                />
              </td>
              <td>
                <Link
                  className="text-accent-fg hover:underline"
                  to={`/collections/${item.collectionId}/items/${item.id}`}
                >
                  {item.title}
                </Link>
              </td>
              <td>{item.condition ?? "—"}</td>
              <td className="text-content-muted">{item.locationPath ?? "—"}</td>
            </RowItem>
          ))}
</RowList>
        </tbody>
      </table>
    </div>
  );
}
