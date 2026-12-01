import { useMemo } from "react";

interface SparklineProps {
  values: number[];
  /** Text read by assistive technology (the numbers are also in the row). */
  label: string;
  width?: number;
  height?: number;
  tone?: "up" | "down" | "flat";
}

const STROKE = { up: "var(--color-danger)", down: "var(--color-success)", flat: "var(--color-content-muted)" };

/** Tiny inline SVG line of a price series. */
export function Sparkline({ values, label, width = 72, height = 22, tone = "flat" }: SparklineProps) {
  const path = useMemo(() => {
    if (values.length < 2) return null;
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const span = hi - lo || 1;
    return values
      .map((v, i) => {
        const x = (i / (values.length - 1)) * (width - 2) + 1;
        const y = height - 2 - ((v - lo) / span) * (height - 4);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  }, [values, width, height]);

  if (!path) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="shrink-0"
    >
      <path d={path} fill="none" stroke={STROKE[tone]} strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  );
}
