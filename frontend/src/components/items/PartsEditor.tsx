import { useTranslation } from "react-i18next";
import { CONDITIONS, CONDITION_KEYS, partName } from "../../lib/parts";
import type { ItemCondition, PartInput } from "../../types/item";
import { SelectControl } from "../ui/Select";

export interface PartTemplate {
  key: string;
  nameEs: string | null;
  nameEn?: string | null;
  role: string;
  /** The catalog dropped this part after the copy was registered. */
  retired?: boolean;
}

interface PartsEditorProps {
  template: PartTemplate[];
  value: PartInput[];
  onChange: (next: PartInput[]) => void;
}

/** Advanced mode: presence, condition and notes for every part of the effective template. */
export function PartsEditor({ template, value, onChange }: PartsEditorProps) {
  const { t } = useTranslation();
  const byKey = new Map(value.map((p) => [p.key, p]));

  const patch = (key: string, change: Partial<PartInput>) => {
    onChange(
      template.map((tpl) => {
        const current = byKey.get(tpl.key) ?? { key: tpl.key, isPresent: false };
        return tpl.key === key ? { ...current, ...change } : current;
      }),
    );
  };

  return (
    <fieldset className="rounded-md border border-border p-3">
      {/* Floated legend sits inside the box: a plain one straddles the top border and offsets the box ~10px. */}
      <legend className="float-left mb-3 w-full p-0 text-sm font-semibold text-content">{t("parts.title")}</legend>
      <ul className="clear-both flex flex-col gap-3">
        {template.map((tpl) => {
          const part = byKey.get(tpl.key) ?? { key: tpl.key, isPresent: false };
          const name = partName(t, tpl.key, tpl.nameEs);
          const base = `part-${tpl.key}`;
          return (
            <li
              key={tpl.key}
              className="grid items-center gap-2 sm:grid-cols-[minmax(9rem,1fr)_10rem_minmax(8rem,1.5fr)]"
            >
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={part.isPresent}
                  onChange={(e) =>
                    patch(tpl.key, {
                      isPresent: e.target.checked,
                      condition: e.target.checked ? part.condition : null,
                    })
                  }
                />
                {name}
                {tpl.retired && (
                  <span className="ml-2 text-xs font-normal text-warning-fg">
                    ({t("parts.retired")})
                  </span>
                )}
              </label>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${base}-cond`} className="sr-only">
                  {t("parts.conditionOf", { part: name })}
                </label>
                <SelectControl
                  id={`${base}-cond`}
                  disabled={!part.isPresent}
                  value={part.condition ?? ""}
                  onChange={(e) =>
                    patch(tpl.key, { condition: (e.target.value || null) as ItemCondition | null })
                  }
                  className="rounded-md border border-border-strong px-2 py-1.5 text-sm disabled:opacity-50"
                >
                  <option value="">—</option>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {t(CONDITION_KEYS[c])}
                    </option>
                  ))}
                </SelectControl>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${base}-notes`} className="sr-only">
                  {t("parts.notesOf", { part: name })}
                </label>
                <input
                  id={`${base}-notes`}
                  type="text"
                  disabled={!part.isPresent}
                  value={part.conditionNotes ?? ""}
                  onChange={(e) => patch(tpl.key, { conditionNotes: e.target.value })}
                  className="rounded-md border border-border-strong px-2 py-1.5 text-sm disabled:opacity-50"
                />
              </div>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
