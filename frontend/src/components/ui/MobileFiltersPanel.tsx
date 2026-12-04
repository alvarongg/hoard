import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface MobileFiltersPanelProps {
  /** Number of active filters, shown on the toggle. */
  count: number;
  /** Toggle text; defaults to "Filters (N)". */
  label?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Below the lg breakpoint the filters collapse behind a "Filters (N)" toggle so the
 * first results are visible on the first screen; from lg up they are always shown.
 */
export function MobileFiltersPanel({ count, label, children, className = "" }: MobileFiltersPanelProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-content hover:bg-surface-muted lg:hidden"
      >
        <span>{label ?? t("ui.filtersToggle", { count })}</span>
        <span aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      <div id={panelId} className={`${open ? "mt-3" : "max-lg:hidden"} lg:mt-0`}>
        {children}
      </div>
    </div>
  );
}
