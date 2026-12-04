import { useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import { useSmartLists } from "../../hooks/useSmartLists";
import { filterToState, stateToFilter } from "../../lib/smartListFilter";
import type { MyItemsState } from "../../lib/collectionSearchState";

interface SmartListsProps {
  state: MyItemsState;
  onApply: (next: MyItemsState) => void;
  /** Saving needs at least one active filter. */
  canSave: boolean;
}

/** Saved filters ("smart lists"): apply one with a click, save the current filter, delete. */
export function SmartLists({ state, onApply, canSave }: SmartListsProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const lists = useSmartLists();
  const [name, setName] = useState("");
  const items = lists.data ?? [];

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    lists.create.mutate(
      { name: trimmed, definition: stateToFilter(state) },
      { onSuccess: () => setName("") },
    );
  };

  return (
    <section aria-labelledby="smart-lists-title" className="space-y-2 text-sm">
      <h3 id="smart-lists-title" className="font-medium">
        {t("smartLists.title")}
      </h3>
      {items.length === 0 ? (
        <p className="text-content-muted">{t("smartLists.empty")}</p>
      ) : (
        <ul className="space-y-1">
          <RowList count={items.length}>
{items.map((list, index) => (
            <RowItem key={list.id} index={index} count={items.length} className="flex items-center gap-1">
              <button
                type="button"
                className="min-w-0 flex-1 truncate rounded px-2 py-1 text-left hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-accent"
                onClick={() => onApply(filterToState(list.definition, state))}
              >
                {list.name}
              </button>
              <button
                type="button"
                className="rounded px-1 text-content-muted hover:text-danger-fg focus:outline-none focus:ring-2 focus:ring-accent"
                disabled={!canWrite}
                aria-label={t("smartLists.delete", { name: list.name })}
                onClick={() => lists.remove.mutate(list.id)}
              >
                ×
              </button>
            </RowItem>
          ))}
</RowList>
        </ul>
      )}
      <form onSubmit={save} className="flex gap-1">
        <input
          value={name}
          maxLength={100}
          aria-label={t("smartLists.name")}
          placeholder={t("smartLists.name")}
          className="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1"
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          disabled={!canSave || !name.trim() || lists.create.isPending}
          className="rounded bg-accent px-2 py-1 text-white disabled:opacity-50"
        >
          {t("smartLists.save")}
        </button>
      </form>
      {lists.create.isError && (
        <p role="alert" className="text-danger-fg">
          {lists.create.error.message}
        </p>
      )}
    </section>
  );
}
