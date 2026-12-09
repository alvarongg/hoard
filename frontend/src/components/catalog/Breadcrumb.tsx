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
    <nav aria-label={t("catalogUx.breadcrumb")} className="min-w-0 max-w-full overflow-hidden text-sm">
      <ol className="flex w-full min-w-0 flex-nowrap items-center gap-1 text-content-muted">
        {items.map((crumb, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${crumb.label}-${i}`} className={last ? "flex min-w-0 items-center gap-1" : "flex min-w-0 shrink items-center gap-1"} style={last ? undefined : { maxWidth: "40%" }}>
              {last || !crumb.to ? (
                <span aria-current={last ? "page" : undefined} title={crumb.label} className={`truncate ${last ? "font-medium text-content" : ""}`}>
                  {crumb.label}
                </span>
              ) : (
                <Link to={crumb.to} state={crumb.state} title={crumb.label} className="truncate text-accent-fg hover:underline">
                  {crumb.label}
                </Link>
              )}
              {!last && <span aria-hidden="true" className="shrink-0">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
