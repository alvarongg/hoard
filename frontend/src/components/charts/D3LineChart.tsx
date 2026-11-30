import { useId, useMemo } from "react";
import { extent, max, min } from "d3-array";
import { scaleLinear, scaleTime } from "d3-scale";
import { line as d3line } from "d3-shape";
import { timeFormat } from "d3-time-format";

export interface ChartPoint {
  x: Date;
  y: number;
}

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  /** Which y axis the series uses (two axes allow USD and ARS side by side). */
  axis: "left" | "right";
  points: ChartPoint[];
  /** Formats values of this series in the data table and the axis. */
  format?: (value: number) => string;
}

interface D3LineChartProps {
  series: ChartSeries[];
  title: string;
  height?: number;
}

const W = 720;
const M = { top: 12, right: 64, bottom: 28, left: 64 };
const fmtDate = timeFormat("%d/%m/%y");

/**
 * Responsive SVG line chart drawn with d3 scales and shapes (React owns the DOM).
 * Exposes the same data as a visually hidden table for assistive technology.
 */
export function D3LineChart({ series, title, height = 260 }: D3LineChartProps) {
  const titleId = useId();
  const innerW = W - M.left - M.right;
  const innerH = height - M.top - M.bottom;

  const model = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    if (all.length === 0) return null;
    const [x0, x1] = extent(all, (p) => p.x) as [Date, Date];
    const x = scaleTime()
      .domain(x0.getTime() === x1.getTime() ? [new Date(+x0 - 864e5), new Date(+x1 + 864e5)] : [x0, x1])
      .range([0, innerW]);
    const yFor = (axis: "left" | "right") => {
      const values = series.filter((s) => s.axis === axis).flatMap((s) => s.points.map((p) => p.y));
      if (values.length === 0) return null;
      const lo = min(values) as number;
      const hi = max(values) as number;
      const pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
      return scaleLinear().domain([Math.max(0, lo - pad), hi + pad]).range([innerH, 0]).nice();
    };
    return { x, left: yFor("left"), right: yFor("right") };
  }, [series, innerW, innerH]);

  if (!model) return null;
  const { x, left, right } = model;

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className="h-auto w-full"
      >
        <title id={titleId}>{title}</title>
        <g transform={`translate(${M.left},${M.top})`}>
          {(left ?? right)?.ticks(5).map((t) => (
            <line
              key={`g${t}`}
              x1={0}
              x2={innerW}
              y1={(left ?? right)!(t)}
              y2={(left ?? right)!(t)}
              stroke="currentColor"
              strokeOpacity={0.1}
            />
          ))}
          {x.ticks(6).map((t) => (
            <text key={+t} x={x(t)} y={innerH + 18} textAnchor="middle" fontSize={10} fill="currentColor">
              {fmtDate(t)}
            </text>
          ))}
          {left?.ticks(5).map((t) => (
            <text key={`l${t}`} x={-8} y={left(t)} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="currentColor">
              {series.find((s) => s.axis === "left")?.format?.(t) ?? t}
            </text>
          ))}
          {right?.ticks(5).map((t) => (
            <text key={`r${t}`} x={innerW + 8} y={right(t)} textAnchor="start" dominantBaseline="middle" fontSize={10} fill="currentColor">
              {series.find((s) => s.axis === "right")?.format?.(t) ?? t}
            </text>
          ))}
          {series.map((s) => {
            const y = s.axis === "left" ? left : right;
            if (!y || s.points.length === 0) return null;
            const path = d3line<ChartPoint>()
              .x((p) => x(p.x))
              .y((p) => y(p.y))(s.points);
            return (
              <g key={s.key}>
                <path d={path ?? ""} fill="none" stroke={s.color} strokeWidth={2} />
                {s.points.length <= 40 &&
                  s.points.map((p) => (
                    <circle key={+p.x} cx={x(p.x)} cy={y(p.y)} r={3} fill={s.color} />
                  ))}
              </g>
            );
          })}
        </g>
      </svg>
      <ul className="mt-1 flex flex-wrap gap-3 text-xs text-content-muted" aria-hidden="true">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1">
            <span className="inline-block h-2 w-4 rounded" style={{ backgroundColor: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
      <table className="sr-only">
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
              <td>{fmtDate(p.x)}</td>
              {series.map((s) => (
                <td key={s.key}>
                  {s.points[i] ? (s.format?.(s.points[i].y) ?? s.points[i].y) : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
