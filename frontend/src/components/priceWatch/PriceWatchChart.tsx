import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { D3LineChart, type ChartSeries } from "../charts/D3LineChart";
import { formatCurrency } from "../../lib/money";
import type { PriceObservation } from "../../types/priceWatch";

/** Price over time in USD (left axis) and ARS (right axis), so FX moves are visible. */
export function PriceWatchChart({ observations }: { observations: PriceObservation[] }) {
  const { t } = useTranslation();
  const series = useMemo<ChartSeries[]>(() => {
    const valid = observations.filter((o) => o.ok && o.priceUsd != null && o.priceArs != null);
    return [
      {
        key: "usd",
        label: "USD",
        color: "#16a34a",
        axis: "left",
        format: (v) => formatCurrency(v, "USD"),
        points: valid.map((o) => ({ x: new Date(o.observedAt), y: Number(o.priceUsd) })),
      },
      {
        key: "ars",
        label: "ARS",
        color: "#2563eb",
        axis: "right",
        format: (v) => formatCurrency(v, "ARS"),
        points: valid.map((o) => ({ x: new Date(o.observedAt), y: Number(o.priceArs) })),
      },
    ];
  }, [observations]);

  if (series[0]?.points.length === 0) {
    return <p className="text-sm text-content-muted">{t("priceWatch.noReadings")}</p>;
  }
  return <D3LineChart series={series} title={t("priceWatch.chartTitle")} />;
}
