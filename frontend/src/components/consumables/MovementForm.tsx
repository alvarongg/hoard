import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toIsoDate } from "../../lib/dates";
import { stepForUnit } from "../../lib/consumableUnits";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import type { Consumable, MovementInput, MovementKind } from "../../types/consumable";

interface MovementFormProps {
  consumable: Consumable;
  isLoading: boolean;
  serverError?: string;
  onSubmit: (data: MovementInput) => void;
  onCancel: () => void;
}

const KINDS: MovementKind[] = ["in", "out", "adjust"];

/** Entry / exit / adjustment. For an adjustment the quantity is the new stock level. */
export function MovementForm({ consumable, isLoading, serverError, onSubmit, onCancel }: MovementFormProps) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<MovementKind>("in");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(toIsoDate(new Date()));
  const [expiresOn, setExpiresOn] = useState(consumable.expiresOn ?? "");
  const options = KINDS.map((value) => ({ value, label: t(`consumables.kinds.${value}`) }));
  const invalid = quantity === "" || Number(quantity) < 0 || (kind !== "adjust" && Number(quantity) <= 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid) return;
    onSubmit({
      kind,
      quantity: Number(quantity),
       reason: reason.trim() || null,
      occurredOn: date,
      ...(kind === "in" && expiresOn ? { expiresOn } : {}),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm text-content-muted">
        {t("consumables.currentStock", { quantity: consumable.quantity, unit: consumable.unit })}
      </p>
      <Select label={t("consumables.kind")} options={options} value={kind} onChange={(e) => setKind(e.target.value as MovementKind)} />
      <Input
        label={kind === "adjust" ? t("consumables.newLevel") : t("consumables.quantity")}
        type="number"
        min="0"
        step={stepForUnit(consumable.unit)}
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
        required
      />
      <Input label={t("consumables.reason")} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      <Input label={t("consumables.date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      {kind === "in" && (
        <Input label={t("consumables.newExpiry")} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
      )}
      {serverError && <p role="alert" className="text-sm text-danger-fg">{serverError}</p>}
      <div className="flex gap-2">
        <Button requiresWrite type="submit" isLoading={isLoading} disabled={invalid}>{t("consumables.register")}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
