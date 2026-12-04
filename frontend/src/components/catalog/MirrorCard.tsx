import { useTranslation } from "react-i18next";
import { useMirror } from "../../hooks/useCatalogSearch";
import { Button } from "../ui/Button";

function gb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(bytes < 1024 ** 3 ? 2 : 1)} GB`;
}

/** Settings › Catálogos: offline image mirror progress, controls and failures. */
export function MirrorCard() {
  const { t } = useTranslation();
  const { status, failures, start, stop } = useMirror();
  const s = status.data;
  if (status.isLoading) return <p role="status">{t("common.loading")}</p>;
  if (status.isError || !s) {
    return (
      <p role="alert" className="text-danger-fg">
        {t("catalogUx.mirror.loadError")}
      </p>
    );
  }
  const pct = s.total > 0 ? Math.round((s.done / s.total) * 100) : 0;
  const running = s.job.running;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium" data-testid="mirror-progress">
        {t("catalogUx.mirror.progress", { done: s.done, total: s.total })}
      </p>
      <progress
        className="w-full"
        max={Math.max(s.total, 1)}
        value={s.done}
        aria-label={t("catalogUx.mirror.progress", { done: s.done, total: s.total })}
      >
        {pct}%
      </progress>
      <p className="text-sm text-content-muted">
        {t("catalogUx.mirror.disk", {
          used: gb(s.mirroredBytes),
          free: gb(s.freeBytes),
        })}
      </p>
      <p className="text-sm text-content-muted">
        {t("catalogUx.mirror.counts", { pending: s.pending, failed: s.failed })}
        {running ? ` · ${t("catalogUx.mirror.running")}` : ""}
      </p>
      {s.retrying > 0 && (
        <p className="text-sm text-content-muted" data-testid="mirror-retrying">
          {t("catalogUx.mirror.retrying", { count: s.retrying })}
        </p>
      )}
      {Object.entries(s.reasons ?? {}).some(([, r]) => Object.keys(r).length > 0) && (
        <ul className="text-sm text-content-muted" aria-label={t("catalogUx.mirror.reasonsTitle")}>
          {Object.entries(s.reasons).flatMap(([status, kinds]) =>
            Object.entries(kinds).map(([kind, n]) => (
              <li key={`${status}-${kind}`}>
                {t(`catalogUx.mirror.status.${status}`, { defaultValue: status })} ·{" "}
                {t(`catalogUx.mirror.reasons.${kind}`, { defaultValue: kind })}: {n}
              </li>
            )),
          )}
        </ul>
      )}
      {s.missing > 0 && (
        <p className="text-sm text-content-muted">
          {t("catalogUx.mirror.missing", { missing: s.missing })}
        </p>
      )}
      {s.job.error && (
        <p role="alert" className="text-sm text-danger-fg">
          {s.job.error}
        </p>
      )}
      {start.isError && (
        <p role="alert" className="text-sm text-danger-fg">
          {t("catalogUx.mirror.startError")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button requiresWrite type="button" disabled={running || start.isPending} onClick={() => start.mutate(false)}>
          {s.done > 0 ? t("catalogUx.mirror.resume") : t("catalogUx.mirror.start")}
        </Button>
        {s.failed > 0 && (
          <Button requiresWrite
            type="button"
            variant="secondary"
            disabled={running || start.isPending}
            onClick={() => start.mutate(true)}
          >
            {t("catalogUx.mirror.retryFailed")}
          </Button>
        )}
        {running && (
          <Button requiresWrite type="button" variant="secondary" onClick={() => stop.mutate()}>
            {t("catalogUx.mirror.stop")}
          </Button>
        )}
      </div>
      {s.failed > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            {t("catalogUx.mirror.failures", { count: s.failed })}
          </summary>
          <ul className="mt-2 max-h-64 overflow-auto text-xs">
            {(failures.data ?? []).map((f) => (
              <li key={f.url} className="break-all py-1">
                <span className="font-mono">{f.url}</span>
                {f.kind ? ` [${t(`catalogUx.mirror.reasons.${f.kind}`, { defaultValue: f.kind })}]` : ""}
                {f.error ? ` — ${f.error}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
