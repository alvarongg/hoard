import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { DURATION, SPRING } from "../../lib/motion";
import { DrawLine } from "../motion/charts";
import { useMotionAllowed } from "../../hooks/useMotionAllowed";
import { useTranslation } from "react-i18next";
import { extent, max, min } from "d3-array";
import { scaleLinear, scaleTime } from "d3-scale";
import { line as d3line } from "d3-shape";
import { formatShortDate, formatDate } from "../../lib/format";

export interface ChartPoint {
  x: Date;
  y: number;
  /** Extra tooltip lines (condition, source, original currency...). */
  details?: string[];
}

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  /** Which y axis the series uses (two axes allow USD and ARS side by side). */
  axis: "left" | "right";
  points: ChartPoint[];
  /** Formats values of this series in the data table, the axis and the tooltip. */
  format?: (value: number) => string;
}

interface D3LineChartProps {
  series: ChartSeries[];
  title: string;
  height?: number;
}

const DEFAULT_WIDTH = 720;
const MIN_WIDTH = 280;
const AXIS_FONT = 11;
const PX_PER_X_TICK = 90;
const TICKS = 5;
const MARGIN_MIN = 36;
const CHAR_WIDTH = 7;
const AXIS_GAP = 14;
const M_TOP = 12;
const M_BOTTOM = 28;
const M_SIDE_X = 20;
const POINT_R = 3.5;
const ACTIVE_R = 6;
const HIT_R = 10;
const TOOLTIP_PCT_FLIP = 60;
const DIMMED_OPACITY = 0.25;
const DENSE_POINTS = 60;
const DENSE_POINT_R = 1.5;
const ACTIVE_SCALE = ACTIVE_R / POINT_R;

/** One tick per calendar day: sub-day ticks would repeat the same "dd/mm" label. */
export function uniqueDayTicks(ticks: Date[]): Date[] {
  const seen = new Set<string>();
  return ticks.filter((tick) => {
    const day = formatShortDate(tick);
    if (seen.has(day)) return false;
    seen.add(day);
    return true;
  });
}

interface Hit {
  seriesIndex: number;
  pointIndex: number;
}

function labelsWidth(labels: string[]): number {
  return Math.max(0, ...labels.map((l) => l.length)) * CHAR_WIDTH + AXIS_GAP;
}

/**
 * Responsive SVG line chart drawn with d3 scales and shapes (React owns the DOM).
 * Margins follow the width of the axis labels so nothing is cut at the edges.
 * Points show a tooltip on hover and via the previous/next buttons (keyboard);
 * the same data is exposed as a visually hidden table for assistive technology.
 */
export function D3LineChart({ series, title, height = 260 }: D3LineChartProps) {
  const allowMotion = useMotionAllowed();
  const { t } = useTranslation();
  const titleId = useId();
  const [W, setWidth] = useState(DEFAULT_WIDTH);
  const boxRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Hit | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const innerH = height - M_TOP - M_BOTTOM;

  useEffect(() => {
    const node = boxRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0);
      if (next >= MIN_WIDTH) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const model = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    if (all.length === 0) return null;
    const axisFor = (axis: "left" | "right") => {
      const values = series
        .filter((s) => s.axis === axis)
        .flatMap((s) => s.points.map((p) => p.y));
      if (values.length === 0) return null;
      const lo = min(values) as number;
      const hi = max(values) as number;
      const pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
      const scale = scaleLinear()
        .domain([Math.max(0, lo - pad), hi + pad])
        .range([innerH, 0])
        .nice();
      const format = series.find((s) => s.axis === axis)?.format;
      const ticks = scale
        .ticks(TICKS)
        .map((value) => ({ value, label: format?.(value) ?? String(value) }));
      return {
        scale,
        ticks,
        width: Math.max(MARGIN_MIN, labelsWidth(ticks.map((k) => k.label))),
      };
    };
    const left = axisFor("left");
    const right = axisFor("right");
    const ml = left?.width ?? MARGIN_MIN;
    const mr = right?.width ?? M_SIDE_X;
    const innerW = W - ml - mr;
    const [x0, x1] = extent(all, (p) => p.x) as [Date, Date];
    const x = scaleTime()
      .domain(
        x0.getTime() === x1.getTime()
          ? [new Date(+x0 - 864e5), new Date(+x1 + 864e5)]
          : [x0, x1],
      )
      .range([0, innerW]);
    return { x, left, right, ml, innerW };
  }, [series, innerH, W]);

  const hits = useMemo<Hit[]>(
    () =>
      series.flatMap((s, seriesIndex) =>
        s.points.map((_, pointIndex) => ({ seriesIndex, pointIndex })),
      ),
    [series],
  );

  if (!model) return null;
  const { x, left, right, ml, innerW } = model;
  const yOf = (axis: "left" | "right") =>
    (axis === "left" ? left : right)?.scale;

  const activeSeries = active ? series[active.seriesIndex] : undefined;
  const activePoint = active
    ? activeSeries?.points[active.pointIndex]
    : undefined;
  const tooltipLines =
    activeSeries && activePoint
      ? [
          `${activeSeries.label}: ${activeSeries.format?.(activePoint.y) ?? activePoint.y}`,
          formatDate(activePoint.x),
          ...(activePoint.details ?? []),
        ]
      : [];
  const activeY =
    activeSeries && activePoint
      ? yOf(activeSeries.axis)?.(activePoint.y)
      : undefined;
  const px = activePoint ? ((ml + x(activePoint.x)) / W) * 100 : 0;
  const py = activeY !== undefined ? ((M_TOP + activeY) / height) * 100 : 0;

  const move = (delta: number): void => {
    if (hits.length === 0) return;
    const current = active
      ? hits.findIndex(
          (h) =>
            h.seriesIndex === active.seriesIndex &&
            h.pointIndex === active.pointIndex,
        )
      : -1;
    const next =
      current === -1
        ? delta > 0
          ? 0
          : hits.length - 1
        : (current + delta + hits.length) % hits.length;
    setActive(hits[next] ?? null);
  };

  return (
    <figure className="w-full" onMouseLeave={() => setActive(null)}>
      <div ref={boxRef} className="relative">
        <svg
          viewBox={`0 0 ${W} ${height}`}
          role="img"
          aria-labelledby={titleId}
          className="block w-full overflow-visible" style={{ height }}
        >
          <title id={titleId}>{title}</title>
          <g transform={`translate(${ml},${M_TOP})`}>
            {(left ?? right)?.ticks.map((k) => (
              <line
                key={`g${k.value}`}
                x1={0}
                x2={innerW}
                y1={(left ?? right)!.scale(k.value)}
                y2={(left ?? right)!.scale(k.value)}
                stroke="currentColor"
                strokeOpacity={0.1}
              />
            ))}
            {uniqueDayTicks(x.ticks(Math.max(2, Math.floor(W / PX_PER_X_TICK)))).map((tick) => (
              <text
                key={+tick}
                x={x(tick)}
                y={innerH + 18}
                textAnchor="middle"
                fontSize={AXIS_FONT}
                fill="currentColor"
              >
                {formatShortDate(tick)}
              </text>
            ))}
            {left?.ticks.map((k) => (
              <text
                key={`l${k.value}`}
                x={-8}
                y={left.scale(k.value)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={AXIS_FONT}
                fill="currentColor"
              >
                {k.label}
              </text>
            ))}
            {right?.ticks.map((k) => (
              <text
                key={`r${k.value}`}
                x={innerW + 8}
                y={right.scale(k.value)}
                textAnchor="start"
                dominantBaseline="middle"
                fontSize={AXIS_FONT}
                fill="currentColor"
              >
                {k.label}
              </text>
            ))}
            {activePoint && (
              <motion.line
                key="guide"
                x1={x(activePoint.x)}
                x2={x(activePoint.x)}
                y1={0}
                y2={innerH}
                stroke="currentColor"
                strokeOpacity={0.25}
                strokeDasharray="3 3"
                initial={allowMotion ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={{ duration: DURATION.fast }}
              />
            )}
            {series.map((s, seriesIndex) => {
              const y = yOf(s.axis);
              if (!y || s.points.length === 0) return null;
              const path = d3line<ChartPoint>()
                .x((p) => x(p.x))
                .y((p) => y(p.y))(s.points);
              return (
                <g key={s.key}>
                  <DrawLine
                    d={path ?? ""}
                    stroke={s.color}
                    opacity={
                      highlight === null || highlight === s.key
                        ? 1
                        : DIMMED_OPACITY
                    }
                  />
                  {s.points.map((p, pointIndex) => {
                    const isActive =
                      active?.seriesIndex === seriesIndex &&
                      active.pointIndex === pointIndex;
                    return (
                      <g
                        key={+p.x}
                        onMouseEnter={() =>
                          setActive({ seriesIndex, pointIndex })
                        }
                      >
                        {/* The wide transparent stroke is the hover target. */}
                        <motion.circle
                          cx={x(p.x)}
                          cy={y(p.y)}
                          r={s.points.length > DENSE_POINTS ? DENSE_POINT_R : POINT_R}
                          fill={s.color}
                          stroke={isActive ? "currentColor" : "transparent"}
                          strokeWidth={isActive ? 1 : HIT_R * 2}
                          style={{
                            transformBox: "fill-box",
                            transformOrigin: "center",
                          }}
                          initial={false}
                          animate={{
                            scale: isActive ? ACTIVE_SCALE : 1,
                            opacity:
                              highlight === null || highlight === s.key
                                ? 1
                                : DIMMED_OPACITY,
                          }}
                          transition={SPRING}
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        </svg>
        {tooltipLines.length > 0 && (
          <motion.div
            role="tooltip"
            key={`${active?.seriesIndex}-${active?.pointIndex}`}
            initial={allowMotion ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: DURATION.fast }}
            className="pointer-events-none absolute z-10 max-w-[60%] rounded-md border border-border bg-surface px-2 py-1 text-xs text-content shadow-md"
            style={{
              left: `${px}%`,
              top: `${py}%`,
              transform: `translate(${px > TOOLTIP_PCT_FLIP ? "-105%" : "8%"}, -110%)`,
            }}
          >
            {tooltipLines.map((line, i) => (
              <div
                key={line + i}
                className={i === 0 ? "font-semibold" : undefined}
              >
                {line}
              </div>
            ))}
          </motion.div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <ul
          className="flex flex-wrap gap-3 text-xs text-content-muted"
          aria-hidden="true"
        >
          {series.map((s) => (
            <li
              key={s.key}
              className="flex items-center gap-1 transition-opacity duration-150"
              style={{
                opacity:
                  highlight === null || highlight === s.key
                    ? 1
                    : DIMMED_OPACITY + 0.35,
              }}
              onMouseEnter={() => setHighlight(s.key)}
              onMouseLeave={() => setHighlight(null)}
            >
              <span
                className="inline-block h-2 w-4 rounded"
                style={{ backgroundColor: s.color }}
              />
              {s.label}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1 text-xs">
          <button
            type="button"
            className="rounded border border-border px-2 py-0.5"
            onClick={() => move(-1)}
          >
            {t("charts.prevPoint")}
          </button>
          <button
            type="button"
            className="rounded border border-border px-2 py-0.5"
            onClick={() => move(1)}
          >
            {t("charts.nextPoint")}
          </button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {tooltipLines.join(", ")}
      </p>
      <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>Date</th>
            {series.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(series[0]?.points ?? []).map((p, i) => (
            <tr key={+p.x}>
              <td>{formatDate(p.x)}</td>
              {series.map((s) => (
                <td key={s.key}>
                  {s.points[i]
                    ? (s.format?.(s.points[i].y) ?? s.points[i].y)
                    : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
