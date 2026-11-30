import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { API_BASE_URL } from "../../services/api";
import type { QueuedOperation } from "../../offline/types";

interface ConflictResolverProps {
  operation: QueuedOperation;
  /** keep=true re-applies the local change, keep=false discards it. */
  onResolve: (id: number, keep: boolean) => void;
}

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "";
}

/** Shows the local change next to the server copy and lets the user choose. */
export function ConflictResolver({ operation, onResolve }: ConflictResolverProps) {
  const { t } = useTranslation();
  const [server, setServer] = useState<unknown>(undefined);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}${operation.endpoint}`)
      .then((r) => (r.ok ? (r.json() as Promise<unknown>) : null))
      .then((data) => {
        if (!cancelled) setServer(data);
      })
      .catch(() => {
        if (!cancelled) setServer(null);
      });
    return () => {
      cancelled = true;
    };
  }, [operation.endpoint]);

  const headingId = `conflict-${operation.id}`;

  return (
    <section aria-labelledby={headingId} className="rounded border border-border p-3">
      <h3 id={headingId} className="font-semibold">
        {t("offline.conflict.title")}: {operation.method} {operation.endpoint}
      </h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <h4 className="text-sm font-medium">{t("offline.conflict.local")}</h4>
          <pre className="overflow-auto rounded bg-surface-muted p-2 text-xs">
            {pretty(operation.body) || "—"}
          </pre>
        </div>
        <div>
          <h4 className="text-sm font-medium">{t("offline.conflict.server")}</h4>
          <pre className="overflow-auto rounded bg-surface-muted p-2 text-xs">
            {server === undefined
              ? t("offline.conflict.loading")
              : server === null
                ? "—"
                : pretty(server)}
          </pre>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="rounded bg-accent px-3 py-1 text-sm text-white"
          onClick={() => onResolve(operation.id, true)}
        >
          {t("offline.conflict.keepLocal")}
        </button>
        <button
          type="button"
          className="rounded border border-border px-3 py-1 text-sm"
          onClick={() => onResolve(operation.id, false)}
        >
          {t("offline.conflict.keepServer")}
        </button>
      </div>
    </section>
  );
}
