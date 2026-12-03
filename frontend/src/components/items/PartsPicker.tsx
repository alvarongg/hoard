import { useTranslation } from "react-i18next";
import type { PartInput } from "../../types/item";
import { PartsEditor, type PartTemplate } from "./PartsEditor";

interface PartsPickerProps {
  template: PartTemplate[];
  value: PartInput[];
  onChange: (next: PartInput[]) => void;
  /** Advanced mode shows the list open; simple mode keeps it behind an expander. */
  open: boolean;
}

/**
 * "Elegir partes": the item's effective parts as rows (have it / condition each),
 * prefilled from the catalog defaults. Collapsed by default in simple mode.
 */
export function PartsPicker({ template, value, onChange, open }: PartsPickerProps) {
  const { t } = useTranslation();
  if (template.length === 0) return null;
  const held = value.filter((p) => p.isPresent).length;
  return (
    <details open={open} className="rounded-md border border-border p-2" data-testid="parts-picker">
      <summary className="cursor-pointer text-sm font-semibold">
        {t("parts.choose")}
        <span className="ml-2 text-xs font-normal text-content-muted">
          {t("parts.chosenCount", { held, total: template.length })}
        </span>
      </summary>
      <div className="mt-2">
        <PartsEditor template={template} value={value} onChange={onChange} />
      </div>
    </details>
  );
}
