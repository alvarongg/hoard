import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { DURATION, EASE_OUT } from "../../lib/motion";
import { useMotionAllowed } from "../../hooks/useMotionAllowed";
import { AnimatedNumber, Skeleton } from "./primitives";

/** Recharts entry duration (ms); kept inside the 120-300 ms+ draw budget for charts. */
export const CHART_ANIMATION_MS = 400;
const CHART_SERIES_STAGGER_MS = 80;
const CHART_EASING = "ease-out";
const TREND_THRESHOLD = 0;

export interface RechartsMotionProps {
  isAnimationActive: boolean;
  animationDuration: number;
  animationEasing: "ease-out";
  animationBegin: number;
}

/** Animation props for a Recharts series; disabled (drawn at once) under reduced motion. */
export function useRechartsMotion(seriesIndex = 0): RechartsMotionProps {
  const animate = useMotionAllowed();
  return {
    isAnimationActive: animate,
    animationDuration: CHART_ANIMATION_MS,
    animationEasing: CHART_EASING,
    animationBegin: seriesIndex * CHART_SERIES_STAGGER_MS,
  };
}

interface DrawLineProps {
  d: string;
  stroke: string;
  strokeWidth?: number;
  /** Dimmed when another series is highlighted. */
  opacity?: number;
}

/** SVG line that draws itself in (stroke-dashoffset via pathLength) and morphs when `d` changes. */
export function DrawLine({ d, stroke, strokeWidth = 2, opacity = 1 }: DrawLineProps) {
  const allowMotion = useMotionAllowed();
  return (
    <motion.path
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      initial={allowMotion ? { pathLength: 0, opacity, d } : false}
      animate={{ pathLength: 1, opacity, d }}
      transition={{ duration: DURATION.slow, ease: EASE_OUT }}
    />
  );
}

interface RevealAreaProps {
  d: string;
  fill: string;
  fillOpacity: number;
}

/** SVG area that fades in and grows from its baseline (opacity + scaleY only). */
export function RevealArea({ d, fill, fillOpacity }: RevealAreaProps) {
  const allowMotion = useMotionAllowed();
  return (
    <motion.path
      fill={fill}
      style={{ transformBox: "fill-box", transformOrigin: "bottom" }}
      initial={allowMotion ? { opacity: 0, scaleY: 0.85, d } : false}
      animate={{ opacity: 1, scaleY: 1, d }}
      transition={{ duration: DURATION.slow, ease: EASE_OUT }}
      fillOpacity={fillOpacity}
    />
  );
}

/** Fades a chart in (used around non-SVG-driven visuals such as lazy Recharts). */
export function ChartReveal({ children }: { children: ReactNode }) {
  const allowMotion = useMotionAllowed();
  return (
    <motion.div
      initial={allowMotion ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.base, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Chart-shaped shimmer placeholder announced as loading. */
export function ChartSkeleton({ className = "h-60" }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("ui.loading")}>
      <Skeleton className={`w-full ${className}`} />
      <span className="sr-only">{t("ui.loading")}</span>
    </div>
  );
}

interface TrendValueProps {
  value: number;
  format?: (n: number) => string;
  className?: string;
}

/** Counter with a sign-aware colour and arrow that cross-fade as the value changes. */
export function TrendValue({ value, format, className = "" }: TrendValueProps) {
  const direction =
    value > TREND_THRESHOLD ? "up" : value < TREND_THRESHOLD ? "down" : "flat";
  const tone =
    direction === "up"
      ? "text-success-fg"
      : direction === "down"
        ? "text-danger-fg"
        : "text-content-muted";
  // Flat values show no glyph: a lone dash next to "0.00" read as a negative zero.
  const arrow = direction === "up" ? "▲" : direction === "down" ? "▼" : null;
  return (
    <span
      className={`inline-flex items-center gap-1 transition-colors duration-200 ${tone} ${className}`}
    >
      {arrow && (
        <motion.span
          key={direction}
          aria-hidden="true"
          initial={{ opacity: 0, y: direction === "down" ? -4 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION.fast }}
        >
          {arrow}
        </motion.span>
      )}
      <AnimatedNumber value={value} format={format} />
    </span>
  );
}

interface AnimatedStatProps {
  /** Final text announced to assistive technology (stable while the counter runs). */
  text: string;
  value: number;
  format?: (n: number) => string;
  /** Colour and arrow follow the sign of `value`. */
  signed?: boolean;
}

/** Visual counter (aria-hidden) paired with the final value as screen-reader text. */
export function AnimatedStat({ text, value, format, signed = false }: AnimatedStatProps) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {signed ? (
          <TrendValue value={value} format={format} />
        ) : (
          <AnimatedNumber value={value} format={format} />
        )}
      </span>
    </>
  );
}
