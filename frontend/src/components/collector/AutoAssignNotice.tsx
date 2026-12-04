import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { dismissAutoAssigned } from "../../lib/autoAssignNotice";
import { useAutoAssignNotice } from "../../hooks/useAutoAssignNotice";
import { Presence } from "../motion";
import type { AutoAssigned, NamedRef } from "../../types/autoAssign";

const NOTICE_TIMEOUT_MS = 12000;
const NAMES_SHOWN = 3;

function joinNames(refs: NamedRef[]): string {
  const shown = refs.slice(0, NAMES_SHOWN).map((ref) => ref.name).join(", ");
  const extra = refs.length - NAMES_SHOWN;
  return extra > 0 ? `${shown} +${extra}` : shown;
}

function messageKey(entry: AutoAssigned): string {
  if (entry.subCategories.length === 0) return "autoAssign.catalogOnly";
  return entry.catalogs.length === 0 ? "autoAssign.subOnly" : "autoAssign.withSub";
}

/** Non-blocking notice: what was linked automatically to a collection. */
export function AutoAssignNotice() {
  const { t } = useTranslation();
  const entries = useAutoAssignNotice();

  useEffect(() => {
    if (entries.length === 0) return undefined;
    const timer = window.setTimeout(dismissAutoAssigned, NOTICE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [entries]);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 w-[min(28rem,calc(100vw-2rem))]">
      <Presence show={entries.length > 0}>
        <div
          role="status"
          className="pointer-events-auto rounded-lg border border-border bg-surface p-4 shadow-lg"
        >
          <ul className="flex flex-col gap-2 text-sm text-content">
            {entries.map((entry) => (
              <li key={entry.collectionId}>
                {t(messageKey(entry), {
                  catalogs: joinNames(entry.catalogs),
                  subs: joinNames(entry.subCategories),
                  collection: entry.collectionName,
                })}{" "}
                <Link
                  to={`/collections/${entry.collectionId}`}
                  onClick={dismissAutoAssigned}
                  className="font-medium text-accent-fg underline"
                >
                  {t("autoAssign.view")}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={dismissAutoAssigned}
            className="mt-2 rounded border border-border px-2 py-1 text-xs text-content hover:bg-surface-muted"
          >
            {t("autoAssign.dismiss")}
          </button>
        </div>
      </Presence>
    </div>
  );
}
