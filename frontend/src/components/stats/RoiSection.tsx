import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { ChartSkeleton } from "../motion/charts";
import { decimalMetric, signedDecimalMetric, percentMetric, withSuffix } from "../../lib/metricFormat";
import { amountOrDash, pnlOrDash } from "../../lib/format";
import { formatPercent } from "../../lib/formatPercent";
import { ErrorMessage } from "../ui/ErrorMessage";
import { MetricCard } from "./MetricCard";
import { RoiGroupTable } from "./RoiGroupTable";
import { ChartContainer } from "../charts/ChartContainer";
import { useRoiReport, useRoiCsvDownload } from "../../hooks/useRoiReport";
import type { ChartSeries } from "../../types/chart";
import type { GroupPnl, ReportCurrency } from "../../types/roi";

const RechartsPnl = lazy(() => import("../charts/RechartsPnl"));

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD" },
  { value: "ARS", label: "ARS" },
];

function pnlSeries(groups: GroupPnl[], realized: string, unrealized: string): ChartSeries[] {
  return [
    {
      key: "realized",
      label: realized,
      marker: "square",
      points: groups.map((g) => ({ label: g.groupName, value: Number(g.realizedPnl) })),
    },
    {
      key: "unrealized",
      label: unrealized,
      marker: "circle",
      points: groups.map((g) => ({ label: g.groupName, value: Number(g.unrealizedPnl) })),
    },
  ];
}

const noData = (pnl: string, roi: string | null) => pnlOrDash(pnl, roi) === "—";

export function RoiSection() {
  const { t } = useTranslation();
  const [currency, setCurrency] = useState<ReportCurrency>("USD");
  const report = useRoiReport(currency);
  const csv = useRoiCsvDownload();
  const data = report.data;
  const pct = (v: string | null | undefined) =>
    formatPercent(v) ?? t("stats.roiUnavailable");

  const series = data ? pnlSeries(data.byCollection, t("roi.realized"), t("roi.unrealized")) : [];
  const chartData = (data?.byCollection ?? []).map((g) => ({
    label: g.groupName,
    realized: Number(g.realizedPnl),
    unrealized: Number(g.unrealizedPnl),
  }));

  return (
    <section aria-label={t("roi.title")} className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-content">{t("roi.title")}</h2>
        <div className="flex items-end gap-3">
          <Select
            label={t("roi.currency")}
            options={CURRENCY_OPTIONS}
            value={currency}
            onChange={(e) => setCurrency(e.target.value as ReportCurrency)}
          />
          <Button requiresWrite variant="secondary" isLoading={csv.isPending} onClick={() => csv.mutate(currency)}>
            {t("roi.exportCsv")}
          </Button>
        </div>
      </div>
      {report.isLoading && <ChartSkeleton />}
      {report.isError && (
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => report.refetch()} />
      )}
      {csv.isError && <p role="alert" className="mt-2 text-sm text-danger-fg">{t("roi.exportFailed")}</p>}
      {data && (
        <>
          {data.incompleteItems > 0 && (
            <p role="status" className="mt-2 text-sm text-warning-fg">
              {t("roi.incomplete", { count: data.incompleteItems })}
            </p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label={t("roi.cost")} value={amountOrDash(data.total.cost, data.currency)}
              empty={amountOrDash(data.total.cost) === "—"}
              numeric={amountOrDash(data.total.cost) === "—" ? undefined : withSuffix(decimalMetric(data.total.cost), data.currency)} />
            <MetricCard label={t("roi.realized")} empty={noData(data.total.realizedPnl, data.total.realizedRoiPercentage)} value={noData(data.total.realizedPnl, data.total.realizedRoiPercentage) ? "—" : `${data.total.realizedPnl} ${data.currency}`}
              numeric={noData(data.total.realizedPnl, data.total.realizedRoiPercentage) ? undefined : withSuffix(signedDecimalMetric(data.total.realizedPnl), data.currency)}
              hint={pct(data.total.realizedRoiPercentage)} />
            <MetricCard label={t("roi.unrealized")} empty={noData(data.total.unrealizedPnl, data.total.unrealizedRoiPercentage)} value={noData(data.total.unrealizedPnl, data.total.unrealizedRoiPercentage) ? "—" : `${data.total.unrealizedPnl} ${data.currency}`}
              numeric={noData(data.total.unrealizedPnl, data.total.unrealizedRoiPercentage) ? undefined : withSuffix(signedDecimalMetric(data.total.unrealizedPnl), data.currency)}
              hint={pct(data.total.unrealizedRoiPercentage)} />
            <MetricCard label={t("roi.totalPnl")} empty={noData(data.total.totalPnl, data.total.roiPercentage)} value={noData(data.total.totalPnl, data.total.roiPercentage) ? "—" : `${data.total.totalPnl} ${data.currency}`}
              numeric={noData(data.total.totalPnl, data.total.roiPercentage) ? undefined : withSuffix(signedDecimalMetric(data.total.totalPnl), data.currency)} />
            <MetricCard label={t("stats.roi")} value={pct(data.total.roiPercentage)}
              empty={data.total.roiPercentage == null}
              numeric={data.total.roiPercentage == null ? undefined : percentMetric(data.total.roiPercentage)} />
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
            <ChartContainer
              title={t("roi.chartTitle")}
              description={t("roi.chartDescription")}
              data={series}
            >
              <Suspense fallback={null}>
                <RechartsPnl
                  data={chartData}
                  realizedLabel={t("roi.realized")}
                  unrealizedLabel={t("roi.unrealized")}
                />
              </Suspense>
            </ChartContainer>
            <div className="space-y-4">
              <RoiGroupTable caption={t("stats.byCollection")} groupHeader={t("stats.byCollection")}
                rows={data.byCollection} />
              <RoiGroupTable caption={t("stats.byCategory")} groupHeader={t("stats.byCategory")}
                rows={data.byCategory} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
