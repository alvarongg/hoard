import type { ChartSeries } from "../types/chart";

/** A chart is empty when there are no points or every value is missing or zero. */
export function isChartEmpty(series: ChartSeries[]): boolean {
  return series.every((s) => s.points.every((p) => !Number.isFinite(p.value) || p.value === 0));
}
