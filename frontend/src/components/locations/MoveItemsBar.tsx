import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import type { LocationOption } from "../../lib/locationTree";

interface MoveItemsBarProps {
  count: number;
  options: LocationOption[];
  onMove: (locationId: string | null) => void;
  onPrintLabels: () => void;
  isPending?: boolean;
}

export function MoveItemsBar({
  count,
  options,
  onMove,
  onPrintLabels,
  isPending = false,
}: MoveItemsBarProps) {
  const { t } = useTranslation();
  const [target, setTarget] = useState("");

  return (
    <div
      role="group"
      aria-label={t("locations.batchActions")}
      className="flex flex-wrap items-end gap-3 rounded border border-border bg-surface-muted p-3"
    >
      <span className="text-sm font-medium" aria-live="polite">
        {t("locations.selectedCount", { count })}
      </span>
      <label className="flex flex-col gap-1 text-sm">
        {t("locations.moveTo")}
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="rounded border border-border bg-surface px-2 py-1"
        >
          <option value="">{t("locations.noLocation")}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <Button
        type="button"
        disabled={count === 0}
        isLoading={isPending}
        onClick={() => onMove(target || null)}
      >
        {t("locations.moveSelected")}
      </Button>
      <Button type="button" variant="secondary" disabled={count === 0} onClick={onPrintLabels}>
        {t("labels.printSelected")}
      </Button>
    </div>
  );
}
