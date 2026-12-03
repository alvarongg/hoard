import { useTranslation } from "react-i18next";
import { useConsumables } from "../../hooks/useConsumables";
import { formatQuantity } from "../../lib/consumables";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import type { MaterialInput } from "../../types/maintenance";

interface MaterialsPickerProps {
  value: MaterialInput[];
  onChange: (next: MaterialInput[]) => void;
}

/** Pick the consumables a maintenance needs, with a quantity each and a live stock check. */
export function MaterialsPicker({ value, onChange }: MaterialsPickerProps) {
  const { t, i18n } = useTranslation();
  const { data: consumables = [] } = useConsumables();
  const byId = new Map(consumables.map((c) => [c.id, c]));
  const taken = new Set(value.map((m) => m.consumableId));

  const update = (index: number, patch: Partial<MaterialInput>) =>
    onChange(value.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  const add = () => {
    const first = consumables.find((c) => !taken.has(c.id));
    if (first) onChange([...value, { consumableId: first.id, quantity: 1 }]);
  };

  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-gray-200 p-3">
      <legend className="px-1 text-sm font-medium">{t("maintenance.materials.title")}</legend>
      {value.length === 0 && <p className="text-sm text-gray-600">{t("maintenance.materials.none")}</p>}
      {value.map((material, index) => {
        const stock = byId.get(material.consumableId);
        const short = stock !== undefined && material.quantity > stock.quantity;
        const options = consumables
          .filter((c) => c.id === material.consumableId || !taken.has(c.id))
          .map((c) => ({ value: c.id, label: `${c.name} (${formatQuantity(c.quantity, i18n.language)} ${c.unit})` }));
        return (
          <div key={material.consumableId} className="grid items-end gap-2 md:grid-cols-[2fr_1fr_auto]">
            <Select
              label={t("maintenance.materials.consumable")}
              options={options}
              value={material.consumableId}
              onChange={(e) => update(index, { consumableId: e.target.value })}
            />
            <Input
              label={t("maintenance.materials.quantity")}
              type="number"
              min="0.001"
              step="any"
              value={material.quantity}
              onChange={(e) => update(index, { quantity: Number(e.target.value) })}
              error={short ? t("maintenance.materials.shortage", { available: formatQuantity(stock.quantity, i18n.language), unit: stock.unit }) : undefined}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => onChange(value.filter((_, i) => i !== index))}
              aria-label={t("maintenance.materials.remove", { name: stock?.name ?? "" })}
            >
              {t("common.delete")}
            </Button>
          </div>
        );
      })}
      <div>
        <Button type="button" variant="secondary" onClick={add} disabled={consumables.every((c) => taken.has(c.id))}>
          {t("maintenance.materials.add")}
        </Button>
      </div>
    </fieldset>
  );
}
