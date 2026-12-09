import { useTranslation } from "react-i18next";
import { useCategoryStats, useTimelineStats, useValuationStats } from "../../hooks/useStats";
import {
  AcquisitionTimelineChart,
  CategoryDistributionChart,
  InvestmentVsValueChart,
  ValuationOverTimeChart,
} from "./StatsCharts";

/** True once the query settled without error and every number in it is missing or zero. */
function isSettledEmpty(values: number[] | undefined, isLoading: boolean, isError: boolean): boolean {
  if (isLoading || isError || !values) return false;
  return values.every((value) => !Number.isFinite(value) || value === 0);
}

/**
 * The four stats charts. When none of them has data they collapse into one compact
 * empty-state row instead of four large "No data" boxes.
 */
export function StatsChartsGrid() {
  const { t } = useTranslation();
  const valuation = useValuationStats();
  const categories = useCategoryStats();
  const timeline = useTimelineStats("month");

  const allEmpty =
    isSettledEmpty(
      valuation.data && [Number(valuation.data.totalInvested), Number(valuation.data.currentValue)],
      valuation.isLoading,
      Boolean(valuation.error),
    ) &&
    isSettledEmpty(
      categories.data?.map((c) => Number(c.currentValue)),
      categories.isLoading,
      Boolean(categories.error),
    ) &&
    isSettledEmpty(
      timeline.data?.flatMap((e) => [Number(e.invested), e.itemCount]),
      timeline.isLoading,
      Boolean(timeline.error),
    );

  if (allEmpty) {
    return (
      <p
        role="status"
        className="rounded-lg border border-dashed border-border bg-surface-muted px-4 py-3 text-sm text-content-muted"
      >
        {t("r26b.stats.chartsEmpty")}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <InvestmentVsValueChart />
      <CategoryDistributionChart />
      <ValuationOverTimeChart />
      <AcquisitionTimelineChart />
    </div>
  );
}
