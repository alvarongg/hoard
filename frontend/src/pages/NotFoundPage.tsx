import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

/** Shown inside the app layout for any unknown route. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center gap-4 py-16 text-center">
      <p aria-hidden="true" className="text-6xl font-bold text-content-muted">404</p>
      <h1 className="text-2xl font-semibold text-content">{t("errors.pageNotFound.title")}</h1>
      <p className="text-content-muted">{t("errors.pageNotFound.description")}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="inline-flex min-h-11 items-center rounded bg-accent px-4 py-2 text-white hover:opacity-90">
          {t("errors.pageNotFound.home")}
        </Link>
        <Link to="/search" className="inline-flex min-h-11 items-center rounded border border-border px-4 py-2 text-content hover:bg-surface-muted">
          {t("errors.pageNotFound.search")}
        </Link>
      </div>
    </section>
  );
}
