import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CONDITION_KEYS, SUMMARY_KEYS } from "../../lib/parts";
import type { CollectionItem } from "../../types/item";
import { AnimatedCollapse, PopOnChange } from "../motion";
import { ItemCard } from "./ItemCard";

interface ItemCopiesGroupProps {
  items: CollectionItem[];
  catalogTitle?: string;
  collectionId?: string;
  onEdit?: (id: string) => void;
}

/** One card for several copies of the same edition: "x2" badge and an expandable copy list. */
export function ItemCopiesGroup({
  items,
  catalogTitle,
  collectionId,
  onEdit,
}: ItemCopiesGroupProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [first] = items;
  if (!first) return null;
  const listId = `copies-${first.id}`;

  return (
    <div className="relative flex h-full flex-col">
      <span
        className="absolute right-2 top-2 z-10 rounded-full bg-accent-hover px-2 py-0.5 text-xs font-bold text-white"
        aria-label={t("copies.countLabel", { count: items.length })}
      >
        <PopOnChange trigger={items.length}>×{items.length}</PopOnChange>
      </span>
      <ItemCard
        item={first}
        catalogTitle={catalogTitle}
        collectionId={collectionId}
        onEdit={onEdit}
        className="h-auto flex-1"
      />
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="mt-1 w-full rounded-md border border-border px-3 py-1 text-sm hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {open ? t("copies.hide") : t("copies.show", { count: items.length })}
      </button>
      <AnimatedCollapse open={open}>
        <ol id={listId} className="mt-2 flex flex-col gap-1 text-sm">
          {items.map((copy, index) => (
            <li
              key={copy.id}
              className="flex flex-wrap items-center gap-2 rounded-md bg-surface-muted px-2 py-1"
            >
              {collectionId ? (
                <Link
                  to={`/collections/${collectionId}/items/${copy.id}`}
                  className="font-medium text-accent-fg underline"
                >
                  {t("copies.copyN", { n: index + 1 })}
                </Link>
              ) : (
                <span className="font-medium">
                  {t("copies.copyN", { n: index + 1 })}
                </span>
              )}
              <span>{t(CONDITION_KEYS[copy.condition])}</span>
              {copy.partsSummary && (
                <span>· {t(SUMMARY_KEYS[copy.partsSummary.code])}</span>
              )}
            </li>
          ))}
        </ol>
      </AnimatedCollapse>
    </div>
  );
}
