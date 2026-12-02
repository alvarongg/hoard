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
}

function MetricFigure({ value, numeric }: { value: string; numeric?: NumericMetric }) {
  if (!numeric) return <>{value}</>;
  return <AnimatedStat text={value} {...numeric} />;
}

/** MetricCard - a single labelled metric. Null-ROI callers pass explanatory text as value. */
export function MetricCard({ label, value, hint, numeric }: MetricCardProps) {
  return (
    <motion.div
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
    >
      <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">
        <MetricFigure value={value} numeric={numeric} />
      </p>
      {hint && (
        <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{hint}</p>
      )}
    </motion.div>
  );
}
