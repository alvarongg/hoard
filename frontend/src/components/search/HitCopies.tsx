import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CONDITION_KEYS } from "../../lib/parts";
import type { SearchHit } from "../../types/dashboard";
import type { ItemCondition } from "../../types/item";

/** "x2" badge plus an expandable list of the copies of one edition in the unified collection view. */
export function HitCopies({ copies }: { copies: SearchHit[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [first] = copies;
  if (!first) return null;
  const listId = `copies-${first.id}`;
  return (
    <div className="text-sm">
      <span
        className="rounded-full bg-accent-hover px-2 py-0.5 text-xs font-bold text-white"
        aria-label={t("copies.countLabel", { count: copies.length })}
      >
        ×{copies.length}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="ml-2 text-xs underline"
      >
        {open ? t("copies.hide") : t("copies.show", { count: copies.length })}
      </button>
      {open && (
        <ol id={listId} className="mt-1 flex flex-col gap-1">
          {copies.map((copy, index) => (
            <li key={copy.id} className="flex gap-2">
              <Link to={`/collections/${copy.collectionId}/items/${copy.id}`} className="underline">
                {t("copies.copyN", { n: index + 1 })}
              </Link>
              <span>{t(CONDITION_KEYS[copy.condition as ItemCondition] ?? "", { defaultValue: copy.condition })}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
