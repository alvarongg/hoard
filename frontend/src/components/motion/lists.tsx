import type { ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { DURATION, EASE_OUT } from "../../lib/motion";
import { STAGGER_VISIBLE, shouldAnimateList } from "./cards";
import { Skeleton } from "./primitives";

const ROW_STAGGER_S = 0.025;
const ROW_SLIDE_PX = 6;

/** Lists above this size skip per-row layout (rows still enter/exit, no reflow animation). */
export const LAYOUT_ROWS_MAX = 40;

interface RowListProps {
  /** Total rows; large lists render a plain fragment (container only). */
  count: number;
  children: ReactNode;
}

/** Wraps rows so adds/removes animate (AnimatePresence) and siblings glide (LayoutGroup). */
export function RowList({ count, children }: RowListProps) {
  if (!shouldAnimateList(count)) return <>{children}</>;
  return (
    <LayoutGroup>
      <AnimatePresence initial>{children}</AnimatePresence>
    </LayoutGroup>
  );
}

interface RowItemProps {
  children: ReactNode;
  className?: string;
  index: number;
  count: number;
  as?: "li" | "tr" | "div";
  role?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
}

/**
 * Animated row: short fade/slide entrance (staggered for the first rows only), fade-out exit
 * and a position-only layout glide. Falls back to the plain element above the list cap.
 */
export function RowItem({
  children,
  className,
  index,
  count,
  as = "li",
  role,
  onClick,
}: RowItemProps) {
  if (!shouldAnimateList(count)) {
    const Plain = as;
    return (
      <Plain className={className} role={role} onClick={onClick}>
        {children}
      </Plain>
    );
  }
  const Tag = motion[as];
  const delay = Math.min(index, STAGGER_VISIBLE) * ROW_STAGGER_S;
  return (
    <Tag
      className={className}
      role={role}
      onClick={onClick}
      layout={count <= LAYOUT_ROWS_MAX && as !== "tr" ? "position" : false}
      initial={{ opacity: 0, y: ROW_SLIDE_PX }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: DURATION.base, ease: EASE_OUT, delay },
      }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
    >
      {children}
    </Tag>
  );
}

/** List-shaped loading placeholder announced like a spinner. */
export function ListSkeleton({
  rows = 5,
  className = "flex flex-col gap-2",
  rowClassName = "h-12",
}: {
  rows?: number;
  className?: string;
  rowClassName?: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("ui.loading")} className={className}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className={rowClassName} />
      ))}
      <span className="sr-only">{t("ui.loading")}</span>
    </div>
  );
}
