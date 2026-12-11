import { useId } from "react";
import { useTranslation } from "react-i18next";
import {
  CANONICAL_REGIONS,
  joinRegions,
  parseRegion,
  regionLabelKey,
} from "../../lib/regions";

export interface RegionSelectProps {
  /** Stored value: one code ('NA') or several joined with '/' ('NA/PAL'). Legacy aliases are read. */
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  error?: string;
  id?: string;
}

/**
 * Multiple-choice region picker (checkbox chips). Stores canonical codes in a stable
 * order ('NA/PAL'); legacy 'NTSC-U'... are shown as the code they map to and normalized
 * when the user changes the selection. A value outside the vocabulary stays visible as
 * a checked chip so existing data is never lost silently.
 */
export function RegionSelect({
  value,
  onChange,
  label,
  disabled,
  error,
  id,
}: RegionSelectProps) {
  const { t } = useTranslation();
  const generated = useId();
  const baseId = id ?? generated;
  const errorId = `${baseId}-error`;
  const { codes, unknown } = parseRegion(value);

  const emit = (nextCodes: string[], nextUnknown: string[]) =>
    onChange(
      [joinRegions(nextCodes), ...nextUnknown].filter(Boolean).join("/"),
    );

  const toggle = (code: string) =>
    emit(
      codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code],
      unknown,
    );

  const chipClass = (checked: boolean) =>
    `flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition motion-safe:active:scale-95 focus-within:ring-2 focus-within:ring-accent ${
      checked
        ? "border-accent bg-accent/10 text-content"
        : "border-border-strong bg-surface text-content-muted hover:bg-surface-muted"
    } ${disabled ? "cursor-not-allowed opacity-60" : ""}`;

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={error ? errorId : undefined}
      className="flex min-w-0 flex-col gap-1"
    >
      <legend className="text-sm font-medium text-content">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {CANONICAL_REGIONS.map((code) => {
          const checked = codes.includes(code);
          return (
            <label key={code} className={chipClass(checked)}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(code)}
                className="h-4 w-4 accent-[var(--color-accent,currentColor)]"
              />
              <span className="font-mono text-xs font-semibold">{code}</span>
              <span>{t(regionLabelKey(code))}</span>
            </label>
          );
        })}
        {unknown.map((token) => (
          <label key={token} className={chipClass(true)}>
            <input
              type="checkbox"
              checked
              onChange={() =>
                emit(
                  codes,
                  unknown.filter((u) => u !== token),
                )
              }
              className="h-4 w-4"
            />
            <span className="font-mono text-xs font-semibold">{token}</span>
            <span>{t("ui.regionSelect.legacy")}</span>
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="text-sm text-danger-fg" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
