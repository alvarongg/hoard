import { useId, useState } from "react";
import { SelectControl } from "../ui/Select";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { useTags } from "../../hooks/useSmartLists";

interface TagsEditorProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
}

/** Free-form labels: type and press Enter (or comma) to add, button to remove. */
export function TagsEditor({ tags, onChange, disabled = false }: TagsEditorProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const pickId = useId();
  const unused = (useTags().data ?? []).filter(
    (k) => !tags.some((x) => x.toLowerCase() === k.tag.toLowerCase()),
  );

  const add = (raw: string) => {
    const tag = raw.trim();
    setDraft("");
    if (!tag || tags.some((x) => x.toLowerCase() === tag.toLowerCase())) return;
    onChange([...tags, tag]);
  };

  return (
    <div>
      <ul className="flex flex-wrap gap-2" aria-label={t("tags.title")}>
        {tags.map((tag) => (
          <li
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-sm"
          >
            {tag}
            <button
              type="button"
              disabled={disabled || !canWrite}
              className="rounded-full px-1 text-content-muted hover:text-danger-fg focus:outline-none focus:ring-2 focus:ring-accent"
              aria-label={t("tags.remove", { tag })}
              onClick={() => onChange(tags.filter((x) => x !== tag))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input
          value={draft}
          disabled={disabled}
          maxLength={30}
          aria-label={t("tags.add")}
          placeholder={t("tags.placeholder")}
          className="rounded-md border border-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            }
          }}
          onBlur={() => add(draft)}
        />
        {unused.length > 0 && (
          <>
            <label htmlFor={pickId} className="sr-only">
              {t("tags.pickExisting")}
            </label>
            <SelectControl
              id={pickId}
              value=""
              disabled={disabled || !canWrite}
              onChange={(e) => add(e.target.value)}
            >
              <option value="">{t("tags.pickExisting")}</option>
              {unused.map((k) => (
                <option key={k.tag} value={k.tag}>
                  {k.tag} ({k.count})
                </option>
              ))}
            </SelectControl>
          </>
        )}
      </div>
    </div>
  );
}
