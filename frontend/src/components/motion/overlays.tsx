import type { HTMLAttributes, ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, EASE_OUT, STAGGER_DELAY } from "../../lib/motion";

const POPOVER_OFFSET_PX = -6;
const MENU_STAGGER_MAX_ITEMS = 12;

const popoverVariants = {
  hidden: { opacity: 0, y: POPOVER_OFFSET_PX, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: DURATION.fast, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: POPOVER_OFFSET_PX,
    scale: 0.97,
    transition: { duration: DURATION.instant },
  },
};

interface PopoverPanelProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
> {
  open: boolean;
  children: ReactNode;
  /** CSS transform-origin so the panel grows from its trigger. */
  origin?: string;
}

/** Dropdown / popover / bell panel: animated enter and exit (transform + opacity only). */
export function PopoverPanel({
  open,
  children,
  origin = "top right",
  style,
  ...rest
}: PopoverPanelProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          {...rest}
          style={{ ...style, transformOrigin: origin }}
          variants={popoverVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const menuListVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: STAGGER_DELAY / 2 } },
};

const menuItemVariants = {
  hidden: { opacity: 0, x: -6 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: DURATION.fast, ease: EASE_OUT },
  },
};

/** `<ul>` whose items stagger in once; only the first items animate. */
export function MenuList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.ul
      className={className}
      variants={menuListVariants}
      initial="hidden"
      animate="visible"
    >
      {children}
    </motion.ul>
  );
}

export function MenuItem({
  children,
  className,
  index = 0,
}: {
  children: ReactNode;
  className?: string;
  index?: number;
}) {
  if (index >= MENU_STAGGER_MAX_ITEMS)
    return <li className={className}>{children}</li>;
  return (
    <motion.li className={className} variants={menuItemVariants}>
      {children}
    </motion.li>
  );
}

/** Subtle tooltip fade/scale. */
export function TooltipSurface({
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <motion.div
      {...(rest as Record<string, unknown>)}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.fast, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}
