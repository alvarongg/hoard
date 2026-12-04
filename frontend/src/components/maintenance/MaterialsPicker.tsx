import { useTranslation } from "react-i18next";
import { useConsumables } from "../../hooks/useConsumables";
import { formatQuantity } from "../../lib/consumables";
import { compatibleUnits, convertQuantity, stepForUnit } from "../../lib/consumableUnits";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Badge } from "../ui/Badge";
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
    if (first) onChange([...value, { consumableId: first.id, quantity: 1, unit: first.unit }]);
  };

  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">{t("maintenance.materials.title")}</legend>
      {value.length === 0 && <p className="text-sm text-content-muted">{t("maintenance.materials.none")}</p>}
      {value.map((material, index) => {
        const stock = byId.get(material.consumableId);
        const unit = material.unit ?? stock?.unit ?? "";
        const inStockUnit = stock ? convertQuantity(material.quantity, unit, stock.unit) : null;
        const reusable = stock !== undefined && !stock.consumesOnUse;
        const short = stock !== undefined && !reusable && (inStockUnit ?? material.quantity) > stock.quantity;
        const unitOptions = stock ? compatibleUnits(stock.unit).map((u) => ({ value: u, label: u })) : [];
        const options = consumables
          .filter((c) => c.id === material.consumableId || !taken.has(c.id))
          .map((c) => ({ value: c.id, label: `${c.name} (${formatQuantity(c.quantity, i18n.language)} ${c.unit})` }));
        return (
          <div key={material.consumableId} className="grid items-end gap-2 md:grid-cols-[2fr_1fr_1fr_auto]">
            <Select
              label={t("maintenance.materials.consumable")}
              options={options}
              value={material.consumableId}
              onChange={(e) => {
                const next = byId.get(e.target.value);
                update(index, { consumableId: e.target.value, unit: next?.unit });
              }}
            />
            <Input
              label={t("maintenance.materials.quantity")}
              type="number"
              min="0.001"
              step={stepForUnit(unit)}
              value={material.quantity}
              onChange={(e) => update(index, { quantity: Number(e.target.value) })}
              error={short ? t("maintenance.materials.shortage", { available: formatQuantity(stock.quantity, i18n.language), unit: stock.unit }) : undefined}
            />
            <Select
              label={t("maintenance.materials.unit")}
              options={unitOptions}
              value={unit}
              disabled={unitOptions.length <= 1}
              onChange={(e) => update(index, { unit: e.target.value })}
            />
            <Button requiresWrite
              type="button"
              variant="secondary"
              onClick={() => onChange(value.filter((_, i) => i !== index))}
              aria-label={t("maintenance.materials.remove", { name: stock?.name ?? "" })}
            >
              {t("common.delete")}
            </Button>
            {reusable && (
              <div className="md:col-span-4">
                <Badge tone="neutral" icon="♻" label={t("maintenance.materials.reusable")} />
                {stock.quantity <= 0 && (
                  <Badge tone="danger" icon="⚠" label={t("maintenance.materials.toolUnavailable")} className="ml-2" />
                )}
              </div>
            )}
            {stock?.expiryStatus === "expired" && (
              <div className="md:col-span-4">
                <Badge tone="danger" icon="⌛" label={t("maintenance.materials.expired", { date: stock.expiresOn ?? "" })} />
              </div>
            )}
          </div>
        );
      })}
      <div>
        <Button requiresWrite type="button" variant="secondary" onClick={add} disabled={consumables.every((c) => taken.has(c.id))}>
          {t("maintenance.materials.add")}
        </Button>
      </div>
    </fieldset>
  );
}
