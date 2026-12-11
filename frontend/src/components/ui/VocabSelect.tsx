import { useTranslation } from "react-i18next";
import { Select } from "./Select";
import type { VocabOption } from "../../lib/conditions";

interface VocabSelectProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly VocabOption[];
  /** Adds an empty option (shown as "None"). */
  allowEmpty?: boolean;
  /** Optional second list shown under its own heading. */
  extraOptions?: readonly VocabOption[];
  extraGroupLabel?: string;
  mainGroupLabel?: string;
  error?: string;
  disabled?: boolean;
}

/**
 * Closed-vocabulary dropdown. A stored value outside the list stays selectable
 * as "(legacy)" so editing a record never silently drops it.
 */
export function VocabSelect({
  id, label, value, onChange, options, allowEmpty = true,
  extraOptions = [], extraGroupLabel, mainGroupLabel, error, disabled,
}: VocabSelectProps) {
  const { t } = useTranslation();
  const grouped = extraOptions.length > 0 && !!extraGroupLabel && !!mainGroupLabel;
  const toOption = (o: VocabOption, group?: string) => ({
    value: o.value, label: t(o.labelKey), group,
  });
  const known = [...options, ...extraOptions].some((o) => o.value === value);
  const items = [
    ...(allowEmpty ? [{ value: "", label: t("ui.select.none"), group: undefined }] : []),
    ...options.map((o) => toOption(o, grouped ? mainGroupLabel : undefined)),
    ...extraOptions.map((o) => toOption(o, extraGroupLabel)),
    ...(value && !known
      ? [{ value, label: t("vocab.legacyValue", { value }), group: undefined }]
      : []),
  ];
  return (
    <Select
      id={id}
      label={label}
      value={value}
      disabled={disabled}
      error={error}
      className="hoard-select w-full bg-surface text-content"
      onChange={(e) => onChange(e.target.value)}
      options={items}
    />
  );
}
