import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export interface Crumb {
  label: string;
  to?: string;
  /** Router state forwarded on navigation (e.g. the origin of the list). */
  state?: unknown;
}

/** "Catálogos › Game Boy › Tetris": the last crumb is the current page. */
export function Breadcrumb({ items }: { items: Crumb[] }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("catalogUx.breadcrumb")} className="text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-content-muted">
        {items.map((crumb, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${crumb.label}-${i}`} className="flex items-center gap-1">
              {last || !crumb.to ? (
                <span aria-current={last ? "page" : undefined} className={last ? "font-medium text-content" : ""}>
                  {crumb.label}
                </span>
              ) : (
                <Link to={crumb.to} state={crumb.state} className="text-accent-fg hover:underline">
                  {crumb.label}
                </Link>
              )}
              {!last && <span aria-hidden="true">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
