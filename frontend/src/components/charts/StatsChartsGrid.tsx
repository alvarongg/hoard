import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { useCategoryStats, useTimelineStats, useValuationStats } from "../../hooks/useStats";
import {
  AcquisitionTimelineChart,
  CategoryDistributionChart,
  InvestmentVsValueChart,
  ValuationOverTimeChart,
} from "./StatsCharts";

interface SettledQuery {
  isLoading: boolean;
  error: Error | null;
}

/** True once the query settled without error and every number in it is missing or zero. */
function isSettledEmpty(query: SettledQuery, values: number[] | undefined): boolean {
  if (query.isLoading || query.error || !values) return false;
  return values.every((value) => !Number.isFinite(value) || value === 0);
}

interface ChartEntry {
  key: string;
  titleKey: string;
  Chart: ComponentType;
  empty: boolean;
}

/**
 * The four stats charts. Charts with data render in the grid; the empty ones collapse
 * into one compact row that names them, instead of large "No data" boxes.
 */
export function StatsChartsGrid() {
  const { t } = useTranslation();
  const valuation = useValuationStats();
  const categories = useCategoryStats();
  const timeline = useTimelineStats("month");

  const timelineEmpty = isSettledEmpty(timeline, timeline.data?.map((e) => Number(e.invested)));
  const charts: ChartEntry[] = [
    {
      key: "investment",
      titleKey: "charts.investmentVsValue",
      Chart: InvestmentVsValueChart,
      empty: isSettledEmpty(
        valuation,
        valuation.data && [Number(valuation.data.totalInvested), Number(valuation.data.currentValue)],
      ),
    },
    {
      key: "categories",
      titleKey: "charts.categoryDistribution",
      Chart: CategoryDistributionChart,
      empty: isSettledEmpty(categories, categories.data?.map((c) => Number(c.currentValue))),
    },
    { key: "valuation", titleKey: "charts.valuationOverTime", Chart: ValuationOverTimeChart, empty: timelineEmpty },
    {
      key: "acquisitions",
      titleKey: "charts.acquisitionTimeline",
      Chart: AcquisitionTimelineChart,
      empty: isSettledEmpty(timeline, timeline.data?.map((e) => e.itemCount)),
    },
  ];
  const withData = charts.filter((c) => !c.empty);
  const empty = charts.filter((c) => c.empty);

  return (
    <div className="space-y-4">
      {withData.length > 0 && (
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 ${withData.length > 1 ? "lg:grid-cols-2" : ""}`}>
          {withData.map(({ key, Chart }) => (
            <Chart key={key} />
          ))}
        </div>
      )}
      {empty.length > 0 && (
        <p
          role="status"
          className="rounded-lg border border-dashed border-border bg-surface-muted px-4 py-3 text-sm text-content-muted"
        >
          {withData.length === 0
            ? t("r26b.stats.chartsEmpty")
            : t("r26b.stats.chartsEmptySome", { charts: empty.map((c) => t(c.titleKey)).join(", ") })}
        </p>
      )}
    </div>
  );
}
