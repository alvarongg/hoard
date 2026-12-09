import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Collection } from "../../../types/collection";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";
import { ItemPanel } from "./ItemPanel";

interface CollectionsPanelProps {
  holding: Collection[];
  others: Collection[];
  onRemove: (collectionId: string) => void;
  onAdd: (collectionId: string, done: () => void) => void;
}

/** Collections that hold this copy; add it to another or take it out of one. */
export function CollectionsPanel({ holding, others, onRemove, onAdd }: CollectionsPanelProps) {
  const { t } = useTranslation();
  const [target, setTarget] = useState("");
  return (
    <ItemPanel id="item-collections" title={t("itemPage.collections")}>
      <ul className="flex flex-col gap-1">
        {holding.map((c) => (
          <li key={c.id} className="flex items-center gap-3 text-sm">
            <span>{c.name}</span>
            {holding.length > 1 && (
              <Button requiresWrite
                variant="secondary"
                type="button"
                onClick={() => onRemove(c.id)}
                aria-label={t("itemPage.removeFrom", { name: c.name })}
              >
                {t("itemPage.remove")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select
            label={t("itemPage.addTo")}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="—"
            options={others.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Button requiresWrite type="button" disabled={!target} onClick={() => onAdd(target, () => setTarget(""))}>
            {t("itemPage.add")}
          </Button>
        </div>
      )}
    </ItemPanel>
  );
}
