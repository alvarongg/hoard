import { useTranslation } from "react-i18next";

/** Global errorElement: friendly message, never exposes the stack. */
export function RouteErrorPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 bg-surface p-6 text-center text-content">
      <div role="alert" className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t("errors.render.title")}</h1>
        <p className="text-content-muted">{t("errors.render.description")}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded bg-accent px-4 py-2 text-white hover:opacity-90">
          {t("errors.render.retry")}
        </button>
        <a href="/" className="inline-flex min-h-11 items-center rounded border border-border px-4 py-2 hover:bg-surface-muted">
          {t("errors.render.home")}
        </a>
      </div>
    </main>
  );
}
