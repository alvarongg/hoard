import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useCollectionCatalogs, useQuickAddItem } from "../../hooks/useCollectorWorkflow";
import type { ItemCondition } from "../../types/item";
import type { LookupMatch } from "../../types/lookup";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

const CONDITIONS: ItemCondition[] = [
  "sealed",
  "mint",
  "near_mint",
  "excellent",
  "good",
  "fair",
  "poor",
];
const DEFAULT_CONDITION: ItemCondition = "good";

interface ScanAddPanelProps {
  collectionId: string;
  /** Canonical code that was scanned (stored on the copy), if any. */
  code: string | null;
  matches: LookupMatch[];
  /** Title suggestion for the "new item" form (e.g. OCR text). */
  suggestedTitle?: string;
  onAdded: (title: string) => void;
}

/** Scan -> propose -> quick add: pick a local match or create a minimal item. */
export function ScanAddPanel({
  collectionId,
  code,
  matches,
  suggestedTitle = "",
  onAdded,
}: ScanAddPanelProps) {
  const { t } = useTranslation();
  const [condition, setCondition] = useState<ItemCondition>(DEFAULT_CONDITION);
  const [title, setTitle] = useState(suggestedTitle);
  const [catalogId, setCatalogId] = useState("");
  const { data: catalogs = [] } = useCollectionCatalogs(collectionId);
  const quickAdd = useQuickAddItem(collectionId);

  const barcode = code ?? undefined;

  const addMatch = (match: LookupMatch) => {
    quickAdd.mutate(
      {
        catalogId: match.catalogId,
        title: match.title,
        collectionItem: { catalogItemId: match.catalogItemId, condition },
        extra: { catalogItemId: match.catalogItemId, barcode },
      },
      { onSuccess: () => onAdded(match.title) },
    );
  };

  const addNew = () => {
    quickAdd.mutate(
      {
        catalogId,
        title: title.trim(),
        collectionItem: { catalogItemId: "new", condition },
        extra: { barcode },
      },
      { onSuccess: () => onAdded(title.trim()) },
    );
  };

  const conditionOptions = CONDITIONS.map((value) => ({
    value,
    label: t(`items.${value}`),
  }));

  return (
    <div className="flex flex-col gap-4">
      <Select
        label={t("scanner.condition")}
        options={conditionOptions}
        value={condition}
        onChange={(event) => setCondition(event.target.value as ItemCondition)}
      />

      <section aria-labelledby="scan-matches-title">
        <h3 id="scan-matches-title" className="mb-2 font-semibold">
          {t("scanner.matches")}
        </h3>
        {matches.length === 0 ? (
          <p className="text-sm text-content-muted">{t("scanner.noMatches")}</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {matches.map((match) => (
              <li
                key={match.catalogItemId}
                className="flex items-center justify-between gap-2 rounded border border-border p-3"
              >
                <span className="text-sm">
                  <strong>{match.title}</strong>
                  <br />
                  <span className="text-content-muted">{match.catalogName}</span>
                  {match.ownedCount > 0 && (
                    <span className="ml-2 rounded bg-warning-soft px-1 text-warning-soft-fg">
                      {t("scanner.owned", { count: match.ownedCount })}
                    </span>
                  )}
                </span>
                <Button requiresWrite
                  type="button"
                  isLoading={quickAdd.isPending}
                  onClick={() => addMatch(match)}
                  aria-label={t("scanner.addMatch", { title: match.title })}
                >
                  {t("scanner.add")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <fieldset className="flex flex-col gap-2 rounded border border-border-strong p-3">
        <legend className="px-1 text-sm font-medium">{t("scanner.newItem")}</legend>
        <Input
          label={t("scanner.titleLabel")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Select
          label={t("scanner.catalog")}
          placeholder={t("scanner.catalogPlaceholder")}
          options={catalogs.map((c) => ({ value: c.id, label: c.name }))}
          value={catalogId}
          onChange={(event) => setCatalogId(event.target.value)}
        />
        {catalogs.length === 0 && (
          <p className="text-sm text-content-muted">{t("scanner.noCatalogs")}</p>
        )}
        <div>
          <Button requiresWrite
            type="button"
            disabled={!title.trim() || !catalogId}
            isLoading={quickAdd.isPending}
            onClick={addNew}
          >
            {t("scanner.createAndAdd")}
          </Button>
        </div>
      </fieldset>
      {quickAdd.isError && (
        <p role="alert" className="text-sm text-danger-fg">
          {t("scanner.addError")}
        </p>
      )}
    </div>
  );
}
