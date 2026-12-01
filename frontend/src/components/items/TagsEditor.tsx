import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTags } from "../../hooks/useSmartLists";

interface TagsEditorProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
}

/** Free-form labels: type and press Enter (or comma) to add, button to remove. */
export function TagsEditor({ tags, onChange, disabled = false }: TagsEditorProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const listId = useId();
  const known = useTags().data ?? [];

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
            className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-sm"
          >
            {tag}
            <button
              type="button"
              disabled={disabled}
              className="rounded-full px-1 text-gray-500 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
          list={listId}
          value={draft}
          disabled={disabled}
          maxLength={30}
          aria-label={t("tags.add")}
          placeholder={t("tags.placeholder")}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            }
          }}
          onBlur={() => add(draft)}
        />
        <datalist id={listId}>
          {known.map((k) => (
            <option key={k.tag} value={k.tag} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
