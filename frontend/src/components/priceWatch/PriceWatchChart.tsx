import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { D3LineChart, type ChartPoint, type ChartSeries } from "../charts/D3LineChart";
import { formatCurrency } from "../../lib/money";
import { GLOBAL_PRICE_KEYS } from "../../types/globalPrice";
import type { PriceObservation } from "../../types/priceWatch";

interface PriceWatchChartProps {
  observations: PriceObservation[];
  /** Where the readings come from (domain or site name), shown in the tooltip. */
  source?: string;
}

/** Price over time in USD (left axis) and ARS (right axis), so FX moves are visible. */
export function PriceWatchChart({ observations, source }: PriceWatchChartProps) {
  const { t } = useTranslation();
  const series = useMemo<ChartSeries[]>(() => {
    const valid = observations.filter((o) => o.ok && o.priceUsd != null && o.priceArs != null);
    const details = (o: PriceObservation): string[] => {
      const lines: string[] = [];
      if (o.price != null && o.currency) lines.push(`${t("priceWatch.tooltip.original")}: ${formatCurrency(Number(o.price), o.currency)}`);
      const conditions = GLOBAL_PRICE_KEYS.filter((k) => o.extraPrices?.[k] != null).map(
        (k) => `${t(`globalPrice.conditions.${k}`)} ${formatCurrency(Number(o.extraPrices?.[k]), "USD")}`,
      );
      if (conditions.length) lines.push(`${t("priceWatch.tooltip.condition")}: ${conditions.join(" · ")}`);
      if (o.stockStatus && o.stockStatus !== "unknown") {
        const qty = o.stockQuantity != null ? ` (${o.stockQuantity})` : "";
        const why = o.stockReason ? ` · ${o.stockSource ? `${t(`priceWatch.stock.source.${o.stockSource}`)}: ` : ""}${o.stockReason}` : "";
        lines.push(`${t("priceWatch.tooltip.stock")}: ${t(`priceWatch.stock.status.${o.stockStatus}`)}${qty}${why}`);
      }
      if (o.currencySource) lines.push(`${t("priceWatch.tooltip.currency")}: ${o.currency ?? ""} (${t(`priceWatch.edit.currencySource.${o.currencySource}`, { defaultValue: o.currencySource })})`);
      if (source) lines.push(`${t("priceWatch.tooltip.source")}: ${source}`);
      return lines;
    };
    const points = (pick: (o: PriceObservation) => number): ChartPoint[] =>
      valid.map((o) => ({ x: new Date(o.observedAt), y: pick(o), details: details(o) }));
    return [
      {
        key: "usd",
        label: "USD",
        color: "#16a34a",
        axis: "left",
        format: (v) => formatCurrency(v, "USD"),
        points: points((o) => Number(o.priceUsd)),
      },
      {
        key: "ars",
        label: "ARS",
        color: "#2563eb",
        axis: "right",
        format: (v) => formatCurrency(v, "ARS"),
        points: points((o) => Number(o.priceArs)),
      },
    ];
  }, [observations, source, t]);

  if (series[0]?.points.length === 0) {
    return <p className="text-sm text-content-muted">{t("priceWatch.noReadings")}</p>;
  }
  return <D3LineChart series={series} title={t("priceWatch.chartTitle")} />;
}
