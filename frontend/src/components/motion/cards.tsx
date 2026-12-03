import type { ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { DURATION, EASE_OUT, HOVER_LIFT_PX, SPRING } from "../../lib/motion";
import { CARD_GRID } from "../../lib/layout";
import { Skeleton } from "./primitives";

/** Above this many items lists render plain: no per-card entrance, layout or exit animation. */
export const ANIMATED_LIST_MAX = 60;
/** Only the first cards (the visible ones) get a staggered entrance. */
export const STAGGER_VISIBLE = 20;
const CARD_STAGGER_S = 0.03;

export function shouldAnimateList(count: number): boolean {
  return count > 0 && count <= ANIMATED_LIST_MAX;
}

interface CardGridProps {
  count: number;
  children: ReactNode;
}

/** Shares layout between cards so filtering/searching reorders smoothly (small lists only). */
export function CardGrid({ count, children }: CardGridProps) {
  if (!shouldAnimateList(count)) return <>{children}</>;
  return (
    <LayoutGroup>
      <AnimatePresence initial>{children}</AnimatePresence>
    </LayoutGroup>
  );
}

interface CardItemProps {
  children: ReactNode;
  className?: string;
  index: number;
  /** Total items in the list; large lists render a plain element. */
  count: number;
  as?: "div" | "li";
  /** Hover lift (disable when the child already handles it, e.g. Card). */
  lift?: boolean;
}

/** List cell: staggered entrance for the first cards, layout reorder, hover lift. */
export function CardItem({
  children,
  className,
  index,
  count,
  as = "div",
  lift = true,
}: CardItemProps) {
  const Tag = motion[as];
  // h-full: the cell fills its grid row so the card inside can stretch.
  const cell = ["h-full", className].filter(Boolean).join(" ");
  if (!shouldAnimateList(count)) {
    const Plain = as;
    return <Plain className={cell}>{children}</Plain>;
  }
  const delay = Math.min(index, STAGGER_VISIBLE) * CARD_STAGGER_S;
  return (
    <Tag
      className={cell}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: DURATION.base, ease: EASE_OUT, delay },
      }}
      exit={{
        opacity: 0,
        scale: 0.97,
        transition: { duration: DURATION.fast },
      }}
      whileHover={lift ? { y: HOVER_LIFT_PX, transition: SPRING } : undefined}
    >
      {children}
    </Tag>
  );
}

/** Pops its content when `trigger` changes (counters, state chips). Transform/opacity only. */
export function PopOnChange({
  children,
  trigger,
  className,
}: {
  children: ReactNode;
  trigger: string | number;
  className?: string;
}) {
  return (
    <motion.span
      key={trigger}
      className={className}
      initial={{ scale: 0.8, opacity: 0.4 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING}
    >
      {children}
    </motion.span>
  );
}

/** Loading placeholder for card grids (announced like a spinner). */
export function CardGridSkeleton({
  cards = 6,
  className = CARD_GRID,
}: {
  cards?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("ui.loading")} className={className}>
      {Array.from({ length: cards }, (_, index) => (
        <Skeleton key={index} className="h-40" />
      ))}
    </div>
  );
}
