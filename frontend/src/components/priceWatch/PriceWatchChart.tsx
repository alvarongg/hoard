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
    const read = observations.filter((o) => o.ok && o.price != null);
    const valid = read.filter((o) => o.priceUsd != null && o.priceArs != null);
    const details = (o: PriceObservation): string[] => {
      const lines: string[] = [];
      if (o.price != null && o.currency && o.priceUsd != null && o.currency !== "USD") {
        lines.push(`${t("priceWatch.tooltip.equivalent")}: ${formatCurrency(Number(o.priceUsd), "USD")}`);
      }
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
    const points = (pick: (o: PriceObservation) => number, rows = valid): ChartPoint[] =>
      rows.map((o) => ({ x: new Date(o.observedAt), y: pick(o), details: details(o) }));
    if (valid.length === 0) {
      // No exchange rate: draw the price as read, in the watch's own currency.
      const currency = [...read].reverse().find((o) => o.currency)?.currency ?? null;
      const native = read.filter((o) => o.currency === currency);
      return [
        {
          key: "native",
          label: currency ?? t("priceWatch.currency.undefinedShort"),
          color: "#16a34a",
          axis: "left",
          format: (v) => (currency ? formatCurrency(v, currency) : String(v)),
          points: points((o) => Number(o.price), native),
        },
      ];
    }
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
  const native = series[0]?.key === "native";
  const title = native
    ? t("priceWatch.currency.nativeChart", { currency: series[0]?.label })
    : t("priceWatch.chartTitle");
  return <D3LineChart series={series} title={title} />;
}
