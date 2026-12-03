import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import type { Consumable, ConsumableCreate } from "../../types/consumable";
import { ConsumablePhoto } from "./ConsumablePhoto";
import { LocationSelect } from "./LocationSelect";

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

/** Create/edit form. Quantity is only editable at creation; later changes are movements. */
export function ConsumableForm({ initialData, categories, isLoading, onSubmit, onCancel }: ConsumableFormProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [name, setName] = useState(initialData?.name ?? "");
  const [category, setCategory] = useState(initialData?.category ?? "other");
  const [unit, setUnit] = useState(initialData?.unit ?? "u");
  const [quantity, setQuantity] = useState("0");
  const [minStock, setMinStock] = useState(String(initialData?.minStock ?? 0));
  const [locationId, setLocationId] = useState(initialData?.locationId ?? "");
  const [notes, setNotes] = useState(initialData?.notes ?? "");
  const [photo, setPhoto] = useState<File | null | undefined>(undefined);
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("consumables.errors.nameRequired"));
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
      locationId: locationId || null,
      notes: notes.trim() || null,
      photo,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Input label={t("consumables.name")} value={name} onChange={(e) => setName(e.target.value)} error={error} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t("consumables.category")} value={category} onChange={(e) => setCategory(e.target.value)} list={listId} />
        <datalist id={listId}>
          {categories.map((value) => (
            <option key={value} value={value}>
              {t(`consumables.categories.${value}`, { defaultValue: value })}
            </option>
          ))}
        </datalist>
        <Input label={t("consumables.unit")} value={unit} onChange={(e) => setUnit(e.target.value)} />
        {!initialData && (
          <Input label={t("consumables.initialQuantity")} type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        )}
        <Input label={t("consumables.minStock")} type="number" min="0" step="any" value={minStock} onChange={(e) => setMinStock(e.target.value)} />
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
          <Button type="button" variant="secondary" onClick={() => setPhoto(null)}>
            {t("consumables.removePhoto")}
          </Button>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Button type="submit" isLoading={isLoading}>{t("common.save")}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
