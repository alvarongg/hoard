import { forwardRef, useId } from "react";

interface SelectOption {
  value: string;
  label: string;
  /** Optional group label: consecutive options sharing it render inside one <optgroup>. */
  group?: string;
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  label: string;
  options: SelectOption[];
  placeholder?: string;
  error?: string;
}

function renderOption(option: SelectOption) {
  return (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  );
}

/** Splits options into runs of consecutive entries with the same group. */
function groupOptions(options: SelectOption[]): { group?: string; items: SelectOption[] }[] {
  const runs: { group?: string; items: SelectOption[] }[] = [];
  for (const option of options) {
    const last = runs[runs.length - 1];
    if (last && last.group === option.group) last.items.push(option);
    else runs.push({ group: option.group, items: [option] });
  }
  return runs;
}

/** Base classes shared by every field (Input, Select, SelectControl). */
export const FIELD_CLASS =
  "rounded-md border bg-surface px-3 py-2 text-sm text-content focus:outline-none focus:ring-2 focus:ring-accent";

/**
 * Bare themed <select> (no label) for filters, toolbars and inline forms.
 * Arrow, right padding, ellipsis and dark-mode colors come from index.css.
 */
export const SelectControl = forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function SelectControl({ className = "", ...props }, ref) {
  return (
    <select
      ref={ref}
      className={`hoard-select ${FIELD_CLASS} border-border-strong ${className}`}
      {...props}
    />
  );
});

export function Select({
  label,
  options,
  placeholder,
  error,
  className = "",
  id: externalId,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const selectId = externalId ?? generatedId;
  const errorId = `${selectId}-error`;

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1">
      <label htmlFor={selectId} className="text-sm font-medium text-content">
        {label}
      </label>
      <select
        id={selectId}
        className={`rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent ${
          error ? "border-danger" : "border-border-strong"
        } ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...props}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {groupOptions(options).map(({ group, items }) =>
          group ? (
            <optgroup key={group} label={group}>
              {items.map(renderOption)}
            </optgroup>
          ) : (
            items.map(renderOption)
          ),
        )}
      </select>
      {error && (
        <p id={errorId} className="text-sm text-danger-fg" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
