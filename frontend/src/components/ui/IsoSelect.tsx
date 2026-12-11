import { Fragment, useId } from "react";

export interface IsoSelectGroup {
  /** Optional optgroup label; omitted = options rendered without group. */
  label?: string;
  options: { value: string; label: string }[];
}

export interface IsoSelectProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  id?: string;
  required?: boolean;
  /** Adds an empty option (shown as `emptyLabel`). */
  includeEmpty?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
}

interface Props extends IsoSelectProps {
  groups: IsoSelectGroup[];
}

/**
 * Labelled native <select> shared by CurrencySelect, CountrySelect and
 * LanguageSelect: keyboard type-ahead, mobile pickers and screen readers work
 * for free. Not meant to be used directly.
 */
export function IsoSelect({
  value, onChange, label, id, required, includeEmpty, emptyLabel = "—",
  disabled, error, className = "", groups,
}: Props) {
  const generated = useId();
  const selectId = id ?? generated;
  const errorId = `${selectId}-error`;
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1">
      <label htmlFor={selectId} className="text-sm font-medium text-content">
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <select
        id={selectId}
        value={value}
        required={required}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`hoard-select min-w-[min(100%,13rem)] rounded-md border bg-surface px-3 py-2 text-sm text-content focus:outline-none focus:ring-2 focus:ring-accent ${
          error ? "border-danger" : "border-border-strong"
        } ${className}`}
      >
        {includeEmpty && <option value="">{emptyLabel}</option>}
        {groups.map((group, index) => {
          const items = group.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ));
          return group.label ? (
            <optgroup key={group.label} label={group.label}>{items}</optgroup>
          ) : (
            <Fragment key={index}>{items}</Fragment>
          );
        })}
      </select>
      {error && (
        <p id={errorId} className="text-sm text-danger-fg" role="alert">{error}</p>
      )}
    </div>
  );
}
