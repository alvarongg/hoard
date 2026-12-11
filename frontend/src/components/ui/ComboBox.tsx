import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "./Input";
import { Select } from "./Select";

/** Value of the "Other..." option; never stored. */
export const COMBO_CUSTOM = "__custom__";

export interface ComboBoxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Known values. Merged with `fetchOptions` results. */
  options?: string[];
  /** Loads existing values (e.g. from /lookup/values); failures leave the static options. */
  fetchOptions?: () => Promise<string[]>;
  /** Label of the input shown after choosing "Other..."; defaults to `label`. */
  customLabel?: string;
  maxLength?: number;
  disabled?: boolean;
  error?: string;
  id?: string;
  autoFocus?: boolean;
  /** Display label of a stored value (e.g. stable key -> translated text); defaults to the value. */
  getLabel?: (value: string) => string;
}

/**
 * Accessible combo box: a native <select> with the existing values plus "Other..." which
 * reveals a text input. No <datalist>: a datalist filters by the prefilled value and showed
 * a single option. A saved value missing from the list stays selectable as the current one.
 */
export function ComboBox({
  label, value, onChange, options = [], fetchOptions, customLabel, maxLength = 200,
  disabled, error, id, autoFocus, getLabel,
}: ComboBoxProps) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<string[]>([]);
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    if (!fetchOptions) return;
    let active = true;
    fetchOptions().then((list) => active && setLoaded(list)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [fetchOptions]);

  const known = [...new Set([...options, ...loaded])];
  if (value && !known.includes(value) && !custom) known.unshift(value);
  const selectOptions = [
    { value: "", label: t("ui.select.none") },
    ...known.map((v) => ({ value: v, label: getLabel ? getLabel(v) : v })),
    { value: COMBO_CUSTOM, label: `✏ ${t("ui.comboBox.other")}` },
  ];

  const select = (next: string) => {
    if (next === COMBO_CUSTOM) {
      setCustom(true);
      onChange("");
      return;
    }
    setCustom(false);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <Select
        id={id}
        autoFocus={autoFocus}
        label={label}
        options={selectOptions}
        value={custom ? COMBO_CUSTOM : value}
        disabled={disabled}
        error={custom ? undefined : error}
        onChange={(e) => select(e.target.value)}
      />
      {custom && (
        <Input
          label={customLabel ?? t("ui.comboBox.customName", { label })}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          error={error}
          onChange={(e) => onChange(e.target.value)}
          autoFocus
        />
      )}
    </div>
  );
}
