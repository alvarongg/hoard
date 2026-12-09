import { motion } from "framer-motion";
import { fadeUp } from "../../lib/motion";
import { AnimatedStat } from "../motion/charts";

interface NumericMetric {
  value: number;
  format: (n: number) => string;
  /** Colour + arrow follow the sign (ROI / profit and loss). */
  signed?: boolean;
}

interface MetricCardProps {
  label: string;
  value: string;
  hint?: string;
  /** When set, the visible figure counts up/changes smoothly; `value` stays the accessible text. */
  numeric?: NumericMetric;
  /** The figure is missing: shown smaller and muted so it does not read as data. */
  empty?: boolean;
}

function MetricFigure({ value, numeric }: { value: string; numeric?: NumericMetric }) {
  if (!numeric) return <>{value}</>;
  return <AnimatedStat text={value} {...numeric} />;
}

/** MetricCard - a single labelled metric. Null-ROI callers pass explanatory text as value. */
export function MetricCard({ label, value, hint, numeric, empty = false }: MetricCardProps) {
  return (
    <motion.div
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      className="rounded-lg border border-border bg-surface p-4"
    >
      <p className="text-sm text-content-muted">{label}</p>
      <p
        className={
          empty
            ? "mt-1 text-base font-normal text-content-muted"
            : "mt-1 text-2xl font-semibold text-content"
        }
      >
        <MetricFigure value={value} numeric={numeric} />
      </p>
      {hint && (
        <p className="mt-1 text-xs text-content-muted">{hint}</p>
      )}
    </motion.div>
  );
}
