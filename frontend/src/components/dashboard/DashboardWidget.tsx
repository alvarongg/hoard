import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "../../lib/utils";

interface DashboardWidgetProps {
  /** Stable key of the widget (test id and anchor). */
  widget: string;
  title: string;
  /** Route of the full list; omitted on the full page itself. */
  seeAllTo?: string;
  className?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** Card shell of every dashboard widget: heading, optional "ver todo" link and a fade-in. */
export function DashboardWidget({ widget, title, seeAllTo, className, actions, children }: DashboardWidgetProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const reduce = useReducedMotion();
  return (
    <motion.section
      aria-labelledby={headingId}
      data-testid={`widget-${widget}`}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border border-border bg-surface p-4 text-content shadow-sm",
        className,
      )}
    >
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold">
          {title}
        </h2>
        <div className="flex items-center gap-3">
          {actions}
          {seeAllTo && (
            <Link
              to={seeAllTo}
              className="text-sm text-accent-fg underline hover:text-accent-hover"
              aria-label={`${t("dashboard.seeAll")}: ${title}`}
            >
              {t("dashboard.seeAll")}
            </Link>
          )}
        </div>
      </header>
      {children}
    </motion.section>
  );
}

export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-content-muted">{children}</p>;
}
