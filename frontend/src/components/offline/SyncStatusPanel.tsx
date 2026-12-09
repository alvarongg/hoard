import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSyncQueue } from "../../hooks/useSyncQueue";
import { PopoverPanel } from "../motion";
import { ConflictResolver } from "./ConflictResolver";

/** Header access to the offline queue: counts, conflicts and failed operations. */
export function SyncStatusPanel() {
  const { t } = useTranslation();
  const {
    counts,
    conflicts,
    failed,
    isSyncing,
    retry,
    resolveConflict,
    discard,
  } = useSyncQueue();
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const attention = counts.pending + counts.conflict + counts.failed;
  // Nothing to show: keep the header clean.
  if (attention === 0 && !isSyncing && !open) return null;

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="rounded border border-border px-3 py-1 text-sm"
      >
        {t("offline.panel.open")} ({attention})
      </button>
      <PopoverPanel
        open={open}
        id={panelId}
        role="region"
        aria-label={t("offline.panel.title")}
        className="absolute right-0 z-20 mt-2 w-96 max-w-[90vw] rounded border border-border bg-surface p-3 shadow-lg"
      >
        <h2 className="font-semibold">{t("offline.panel.title")}</h2>
        {isSyncing && <p role="status">{t("offline.syncing")}</p>}
        <ul className="mt-2 text-sm">
          {(["pending", "applied", "conflict", "failed"] as const).map((s) => (
            <li key={s}>
              {t(`offline.sync.${s}`)}: {counts[s]}
            </li>
          ))}
        </ul>

        {conflicts.length > 0 && (
          <div className="mt-3 space-y-2">
            {conflicts.map((op) => (
              <ConflictResolver
                key={op.id}
                operation={op}
                onResolve={resolveConflict}
              />
            ))}
          </div>
        )}

        {failed.length > 0 && (
          <section className="mt-3" aria-labelledby={`${panelId}-failed`}>
            <h3 id={`${panelId}-failed`} className="font-semibold">
              {t("offline.failed.title")}
            </h3>
            <ul className="space-y-2 text-sm">
              {failed.map((op) => (
                <li key={op.id}>
                  <span>
                    {op.method} {op.endpoint}: {op.error}
                  </span>
                  <span className="ml-2 inline-flex gap-2">
                    <button type="button" onClick={() => void retry(op.id)}>
                      {t("offline.retry")}
                    </button>
                    <button type="button" onClick={() => void discard(op.id)}>
                      {t("offline.discard")}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </PopoverPanel>
    </div>
  );
}
