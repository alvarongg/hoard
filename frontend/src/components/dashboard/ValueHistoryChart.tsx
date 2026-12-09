import { useId, useMemo } from "react";
import { extent, max } from "d3-array";
import { scaleLinear, scaleTime } from "d3-scale";
import { area as d3area, line as d3line } from "d3-shape";
import { formatDate, formatShortDate } from "../../lib/format";
import { useTranslation } from "react-i18next";
import { DrawLine, RevealArea } from "../motion/charts";
import { formatCurrency } from "../../lib/money";
import type { ValuePoint } from "../../types/dashboard";

const W = 720;
const H = 240;
const M = { top: 12, right: 28, bottom: 26, left: 72 };

interface Props {
  points: ValuePoint[];
  currency: "USD" | "ARS";
}

/** d3 area chart: cumulative amount paid vs. estimated value of the collection. */
export function ValueHistoryChart({ points, currency }: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const data = useMemo(
    () =>
      points.map((p) => ({
        x: new Date(`${p.date}T00:00:00`),
        paid: currency === "USD" ? p.paidUsd : p.paidArs,
        value: currency === "USD" ? p.valueUsd : p.valueArs,
      })),
    [points, currency],
  );

  const model = useMemo(() => {
    if (data.length === 0) return null;
    const [x0, x1] = extent(data, (d) => d.x) as [Date, Date];
    const x = scaleTime()
      .domain(x0.getTime() === x1.getTime() ? [new Date(+x0 - 864e5), x1] : [x0, x1])
      .range([M.left, W - M.right]);
    const top = max(data, (d) => Math.max(d.paid, d.value)) || 1;
    const y = scaleLinear().domain([0, top]).range([H - M.bottom, M.top]).nice();
    const areaOf = (key: "paid" | "value") =>
      d3area<(typeof data)[number]>()
        .x((d) => x(d.x))
        .y0(y(0))
        .y1((d) => y(d[key]))(data) ?? "";
    const lineOf = (key: "paid" | "value") =>
      d3line<(typeof data)[number]>()
        .x((d) => x(d.x))
        .y((d) => y(d[key]))(data) ?? "";
    return {
      x,
      y,
      valueArea: areaOf("value"),
      paidArea: areaOf("paid"),
      valueLine: lineOf("value"),
      paidLine: lineOf("paid"),
    };
  }, [data]);

  if (!model) return null;
  const fmt = (v: number) => formatCurrency(v, currency);
  const yTicks = model.y.ticks(4);
  const seenLabels = new Set<string>();
  const xTicks = model.x.ticks(5).filter((d) => {
    const label = formatShortDate(d);
    if (seenLabels.has(label)) return false;
    seenLabels.add(label);
    return true;
  });
  const last = data[data.length - 1]!;
  const summary = t("dashboard.valueChart.summary", {
    paid: fmt(last.paid),
    value: fmt(last.value),
  });

  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-labelledby={titleId}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        data-testid="value-history-chart"
      >
        <title id={titleId}>{`${t("dashboard.valueChart.title")}. ${summary}`}</title>
        {yTicks.map((v) => (
          <g key={v} transform={`translate(0 ${model.y(v)})`}>
            <line x1={M.left} x2={W - M.right} stroke="var(--color-border)" strokeDasharray="2 3" />
            <text x={M.left - 6} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-content-muted)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {xTicks.map((d) => (
          <text
            key={d.getTime()}
            x={model.x(d)}
            y={H - 8}
            textAnchor="middle"
            fontSize={11}
            fill="var(--color-content-muted)"
          >
            {formatShortDate(d)}
          </text>
        ))}
        <RevealArea d={model.valueArea} fill="var(--color-accent)" fillOpacity={0.2} />
        <RevealArea d={model.paidArea} fill="var(--color-content-muted)" fillOpacity={0.2} />
        <DrawLine d={model.valueLine} stroke="var(--color-accent)" />
        <DrawLine d={model.paidLine} stroke="var(--color-content-muted)" />
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-content-muted">
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 rounded-sm bg-accent" />
          {t("dashboard.valueChart.value")}
        </span>
        <span>
          <span aria-hidden="true" className="mr-1 inline-block h-2 w-3 rounded-sm bg-content-muted" />
          {t("dashboard.valueChart.paid")}
        </span>
      </figcaption>
      <div className="sr-only">
      <table>
        <caption>{t("dashboard.valueChart.title")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("dashboard.valueChart.date")}</th>
            <th scope="col">{t("dashboard.valueChart.paid")}</th>
            <th scope="col">{t("dashboard.valueChart.value")}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.x.getTime()}>
              <td>{formatDate(d.x)}</td>
              <td>{fmt(d.paid)}</td>
              <td>{fmt(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
