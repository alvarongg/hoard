import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { stepForUnit } from "../../lib/consumableUnits";
import { Input } from "../ui/Input";
import type { Consumable, ConsumableCreate } from "../../types/consumable";
import { CategorySelect } from "./CategorySelect";
import { ConsumablePhoto } from "./ConsumablePhoto";
import { LocationSelect } from "./LocationSelect";
import { UnitSelect } from "./UnitSelect";

export interface ConsumableFormValues extends ConsumableCreate {
  /** ``File`` = new photo, ``null`` = remove it, ``undefined`` = unchanged. */
  photo?: File | null;
}

interface ConsumableFormProps {
  initialData?: Consumable | null;
  categories: string[];
  isLoading: boolean;
  onSubmit: (values: ConsumableFormValues) => void;
  onCancel: () => void;
}

const REUSABLE_CATEGORY = "tools";
const DEFAULT_WARN_DAYS = 30;

/** Create/edit form. Quantity is only editable at creation; later changes are movements. */
export function ConsumableForm({ initialData, categories, isLoading, onSubmit, onCancel }: ConsumableFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialData?.name ?? "");
  const [category, setCategory] = useState(initialData?.category ?? "other");
  const [consumesOnUse, setConsumesOnUse] = useState(
    initialData?.consumesOnUse ?? category !== REUSABLE_CATEGORY,
  );
  const [reusableTouched, setReusableTouched] = useState(Boolean(initialData));
  const [expiresOn, setExpiresOn] = useState(initialData?.expiresOn ?? "");
  const [warnDays, setWarnDays] = useState(String(initialData?.expiryWarnDays ?? DEFAULT_WARN_DAYS));
  const [unit, setUnit] = useState(initialData?.unit ?? "u");
  const [quantity, setQuantity] = useState("0");
  const [minStock, setMinStock] = useState(String(initialData?.minStock ?? 0));
  const [locationId, setLocationId] = useState(initialData?.locationId ?? "");
  const [notes, setNotes] = useState(initialData?.notes ?? "");
  const [photo, setPhoto] = useState<File | null | undefined>(undefined);
  const [error, setError] = useState<string>();

  const changeCategory = (next: string) => {
    setCategory(next);
    if (!reusableTouched) setConsumesOnUse(next !== REUSABLE_CATEGORY);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("consumables.errors.nameRequired"));
      return;
    }
    if (!category.trim() || !unit.trim()) {
      setError(t("consumables.errors.categoryUnitRequired"));
      return;
    }
    if (Number(minStock) < 0 || Number(quantity) < 0) {
      setError(t("consumables.errors.negative"));
      return;
    }
    onSubmit({
      name: name.trim(),
      category: category.trim() || "other",
      unit: unit.trim() || "u",
      quantity: Number(quantity),
      minStock: Number(minStock),
      consumesOnUse,
      expiresOn: expiresOn || null,
      expiryWarnDays: Number(warnDays) || 0,
      locationId: locationId || null,
      notes: notes.trim() || null,
      photo,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Input label={t("consumables.name")} value={name} onChange={(e) => setName(e.target.value)} error={error} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <CategorySelect value={category} categories={categories} onChange={changeCategory} />
        <UnitSelect value={unit} onChange={setUnit} />
        {!initialData && (
          <Input label={t("consumables.initialQuantity")} type="number" min="0" step={stepForUnit(unit)} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        )}
        <Input label={t("consumables.minStock")} type="number" min="0" step={stepForUnit(unit)} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          role="switch"
          className="mt-1"
          checked={!consumesOnUse}
          onChange={(e) => {
            setReusableTouched(true);
            setConsumesOnUse(!e.target.checked);
          }}
        />
        <span>
          <span className="font-medium">{t("consumables.reusable")}</span>
          <span className="block text-content-muted">{t("consumables.reusableHint")}</span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t("consumables.expiresOn")} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
        <Input label={t("consumables.expiryWarnDays")} type="number" min="0" max="3650" step="1" value={warnDays} onChange={(e) => setWarnDays(e.target.value)} disabled={!expiresOn} />
      </div>
      <LocationSelect value={locationId} onChange={setLocationId} />
      <Input label={t("consumables.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex items-end gap-3">
        {initialData && photo === undefined && <ConsumablePhoto consumable={initialData} />}
        <Input
          label={t("consumables.photo")}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? undefined)}
        />
        {initialData?.hasPhoto && photo !== null && (
          <Button requiresWrite type="button" variant="secondary" onClick={() => setPhoto(null)}>
            {t("consumables.removePhoto")}
          </Button>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Button requiresWrite type="submit" isLoading={isLoading}>{t("common.save")}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
