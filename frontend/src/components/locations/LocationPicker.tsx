import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import type { LocationOption } from "../../lib/locationTree";
import { SelectControl } from "../ui/Select";

export const PICKER_MAX_VISIBLE = 50;

interface LocationPickerProps {
  options: LocationOption[];
  value: string | null;
  onSelect: (locationId: string | null) => void;
  onCreate?: (name: string, parentId: string | null) => void;
  isCreating?: boolean;
  onCancel?: () => void;
}

/** Searchable location tree: every option shows its full path ("Casa > Estantería"). */
export function LocationPicker({
  options,
  value,
  onSelect,
  onCreate,
  isCreating = false,
  onCancel,
}: LocationPickerProps) {
  const { t } = useTranslation();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const hits = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
    return hits.slice(0, PICKER_MAX_VISIBLE);
  }, [options, query]);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-muted p-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId} className="text-sm font-medium">
          {t("locations.picker.search")}
        </label>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="rounded border border-border bg-surface px-2 py-1 text-sm"
        />
      </div>
      <p className="sr-only" role="status">
        {t("locations.picker.results", { count: visible.length })}
      </p>
      <ul aria-label={t("locations.treeLabel")} className="flex max-h-64 flex-col gap-1 overflow-y-auto">
        {visible.map((option) => (
          <li key={option.id} style={{ paddingLeft: `${option.depth * 12}px` }}>
            <button
              type="button"
              aria-pressed={option.id === value}
              onClick={() => onSelect(option.id)}
              title={option.label}
              className={`w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-surface focus-visible:outline focus-visible:outline-2 ${
                option.id === value ? "bg-surface font-semibold" : ""
              }`}
            >
              {option.label}
            </button>
          </li>
        ))}
        {visible.length === 0 && (
          <li className="px-2 py-1 text-sm text-content-muted">{t("locations.picker.none")}</li>
        )}
      </ul>
      {creating && onCreate ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onCreate(name.trim(), parentId || null);
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            {t("locations.name")}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded border border-border bg-surface px-2 py-1"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("locations.picker.parent")}
            <SelectControl
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="rounded border border-border bg-surface px-2 py-1"
            >
              <option value="">{t("locations.root")}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </SelectControl>
          </label>
          <Button type="submit" isLoading={isCreating} disabled={!name.trim()}>
            {t("locations.picker.createAndUse")}
          </Button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {onCreate && !creating && (
          <Button requiresWrite type="button" variant="secondary" onClick={() => setCreating(true)}>
            {t("locations.picker.createNew")}
          </Button>
        )}
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
      </div>
    </div>
  );
}
