import { useId } from "react";
import { useTranslation } from "react-i18next";
import { formatLanguages, parseLanguages } from "../../lib/languageList";
import { ISO_639_CODES, languageOptions } from "../../lib/languages";
import { FIELD_CLASS } from "./Select";

export interface LanguageMultiSelectProps {
  /** Stored list ('En,Fr,De'); lowercase ('es') and spaces are tolerated on read. */
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
  error?: string;
  id?: string;
}

/**
 * Multiple ISO 639-1 languages shown as removable chips, with a native select to add
 * more. Saves the catalog's format ('En,Fr,De'). Values that are not ISO codes
 * (e.g. 'English') stay visible as chips and are kept until the user removes them.
 */
export function LanguageMultiSelect({
  value, onChange, label, disabled, error, id,
}: LanguageMultiSelectProps) {
  const { t, i18n } = useTranslation();
  const generated = useId();
  const baseId = id ?? generated;
  const errorId = `${baseId}-error`;
  const locale = i18n?.language || "en";
  const { codes, unknown } = parseLanguages(value);
  const names = new Map(languageOptions(locale).map((o) => [o.code, o.label]));

  const emit = (nextCodes: string[], nextUnknown: string[]) =>
    onChange([formatLanguages(nextCodes), ...nextUnknown].filter(Boolean).join(","));

  const remaining = languageOptions(locale).filter(
    (o) => ISO_639_CODES.includes(o.code) && !codes.includes(o.code),
  );

  const chip = (key: string, text: string, onRemove: () => void) => (
    <li key={key} className="flex items-center gap-1 rounded-full border border-border-strong bg-surface-muted pl-3 text-sm">
      <span>{text}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={t("ui.languageMulti.remove", { name: text })}
        className="flex h-11 w-11 items-center justify-center rounded-full text-content-muted hover:text-danger-fg focus:outline-none focus:ring-2 focus:ring-accent"
      >
        <span aria-hidden="true">×</span>
      </button>
    </li>
  );

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={baseId} className="text-sm font-medium text-content">{label}</label>
      {(codes.length > 0 || unknown.length > 0) && (
        <ul aria-label={t("ui.languageMulti.selected")} className="flex flex-wrap gap-2">
          {codes.map((code) =>
            chip(code, `${names.get(code) ?? code} (${code})`, () =>
              emit(codes.filter((c) => c !== code), unknown),
            ),
          )}
          {unknown.map((token) =>
            chip(`u-${token}`, token, () => emit(codes, unknown.filter((u) => u !== token))),
          )}
        </ul>
      )}
      <select
        id={baseId}
        value=""
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => e.target.value && emit([...codes, e.target.value], unknown)}
        className={`hoard-select ${FIELD_CLASS} ${error ? "border-danger" : "border-border-strong"}`}
      >
        <option value="">{t("ui.languageMulti.add")}</option>
        {remaining.map((o) => (
          <option key={o.code} value={o.code}>{`${o.label} (${o.code})`}</option>
        ))}
      </select>
      {error && <p id={errorId} className="text-sm text-danger-fg" role="alert">{error}</p>}
    </div>
  );
}
