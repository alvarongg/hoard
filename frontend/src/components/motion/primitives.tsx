import { formatNumber } from "../../lib/format";
import { useEffect, type ReactNode } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type HTMLMotionProps,
} from "framer-motion";
import { useMotionPreference } from "./MotionProvider";
import {
  DURATION,
  HOVER_LIFT_PX,
  SPRING,
  TAP_SCALE,
  fade,
  fadeUp,
  scaleIn,
  staggerContainer,
} from "../../lib/motion";

interface WithChildren {
  children: ReactNode;
  className?: string;
}

/** Fade + rise on mount. */
export function FadeIn({
  children,
  className,
  delay = 0,
}: WithChildren & { delay?: number }) {
  return (
    <motion.div
      className={className}
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      transition={{ delay }}
    >
      {children}
    </motion.div>
  );
}

/** Route-level transition: re-keyed by `routeKey`, entry animation only (no blocking exit). */
export function PageTransition({
  children,
  routeKey,
  className,
}: WithChildren & { routeKey: string }) {
  return (
    <motion.div
      key={routeKey}
      className={className}
      variants={fade}
      initial="hidden"
      animate="visible"
    >
      {children}
    </motion.div>
  );
}

export function StaggerList({
  children,
  className,
  as = "ul",
}: WithChildren & { as?: "ul" | "div" | "ol" }) {
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {children}
    </Tag>
  );
}

export function StaggerItem({
  children,
  className,
  as = "li",
}: WithChildren & { as?: "li" | "div" }) {
  const Tag = motion[as];
  return (
    <Tag className={className} variants={fadeUp} layout="position">
      {children}
    </Tag>
  );
}

/** Tap feedback wrapper (scale down). */
export function ScaleOnTap({ children, className }: WithChildren) {
  return (
    <motion.div
      className={className}
      whileTap={{ scale: TAP_SCALE }}
      transition={SPRING}
    >
      {children}
    </motion.div>
  );
}

/** Card lift on hover. */
export function HoverLift({
  children,
  className,
  ...rest
}: WithChildren & HTMLMotionProps<"div">) {
  return (
    <motion.div
      className={className}
      whileHover={{ y: HOVER_LIFT_PX }}
      transition={SPRING}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Counts up to `value`; renders the final value immediately under reduced motion. */
export function AnimatedNumber({
  value,
  format = (n: number) => formatNumber(Math.round(n)),
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const osReduce = useReducedMotion();
  const { reduceMotion } = useMotionPreference();
  const reduce = osReduce || reduceMotion;
  const motionValue = useMotionValue(reduce ? value : 0);
  const text = useTransform(motionValue, format);

  useEffect(() => {
    if (reduce) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration: DURATION.slow * 2,
      ease: "easeOut",
    });
    return () => controls.stop();
  }, [value, reduce, motionValue]);

  return <motion.span className={className}>{text}</motion.span>;
}

/** Shimmer skeleton block (CSS animation on transform; disabled by reduced-motion CSS). */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`hoard-skeleton rounded-md bg-surface-muted ${className}`}
    />
  );
}

/** Height/opacity collapse for disclosure sections. */
export function AnimatedCollapse({
  open,
  children,
  className,
}: WithChildren & { open: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className={className}
          style={{ overflow: "hidden" }}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: DURATION.base }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Mount/unmount animation for toasts, drawers, popovers. */
export function Presence({
  show,
  children,
  className,
}: WithChildren & { show: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className={className}
          variants={scaleIn}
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

/** Progress bar whose fill animates with transform only. */
export function AnimatedProgress({
  value,
  label,
  className = "",
}: {
  value: number;
  label: string;
  className?: string;
}) {
  const clamped = Math.min(1, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      className={`h-2 w-full overflow-hidden rounded-full bg-surface-muted ${className}`}
    >
      <motion.div
        className="h-full w-full origin-left rounded-full bg-accent"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: DURATION.slow, ease: "easeOut" }}
      />
    </div>
  );
}

/** Animated success check (stroke draw). */
export function SuccessCheck({
  className = "h-6 w-6 text-success-fg",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      className={className}
      aria-hidden="true"
    >
      <motion.circle
        cx="12"
        cy="12"
        r="10"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: DURATION.slow }}
      />
      <motion.path
        d="M7 12.5l3.5 3.5L17 9"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: DURATION.slow, delay: 0.15 }}
      />
    </svg>
  );
}
