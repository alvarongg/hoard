import type { ReactNode } from "react";

interface ItemPanelProps {
  /** Stable id: heading id and `aria-labelledby` target. */
  id: string;
  title: string;
  children: ReactNode;
  /** Visually hide the title (the heading stays for screen readers). */
  hideTitle?: boolean;
  className?: string;
}

const SURFACE = "min-w-0 rounded-lg border border-border bg-surface p-4";

/** Titled card used by every tab of the owned-copy page. */
export function ItemPanel({ id, title, children, hideTitle = false, className = "" }: ItemPanelProps) {
  return (
    <section aria-labelledby={id} className={`${hideTitle ? "" : SURFACE} ${className}`}>
      <h2 id={id} className={hideTitle ? "sr-only" : "text-lg font-semibold text-content"}>
        {title}
      </h2>
      <div className={hideTitle ? "" : "mt-3"}>{children}</div>
    </section>
  );
}

/** Grid of columns; three of them side by side on a 16:9 screen. */
export function ItemColumns({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">{children}</div>;
}

/** Column of stacked panels. */
export function ItemColumn({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-4">{children}</div>;
}
