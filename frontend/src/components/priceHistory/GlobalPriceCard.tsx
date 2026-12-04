import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { formatDate } from "../../lib/format";
import { useGlobalPrice } from "../../hooks/useGlobalPrice";
import { formatCurrency } from "../../lib/money";
import { GLOBAL_PRICE_KEYS, type GlobalPriceKey } from "../../types/globalPrice";
import { D3LineChart, type ChartSeries } from "../charts/D3LineChart";
import { ExternalAnchor } from "../catalog/SourcesList";
import { Card } from "../ui/Card";
import { Money } from "../ui/Money";

/** Maps the history `condition` value (snake_case, never key-converted) to a price key. */
const HISTORY_KEY: Record<string, GlobalPriceKey> = {
  loose: "loose",
  cib: "cib",
  new: "new",
  graded: "graded",
  box_only: "boxOnly",
  manual_only: "manualOnly",
};
const COLORS: Record<GlobalPriceKey, string> = {
  loose: "#6b7280",
  cib: "#16a34a",
  new: "#2563eb",
  graded: "#9333ea",
  boxOnly: "#d97706",
  manualOnly: "#0891b2",
};

interface GlobalPriceCardProps {
  catalogItemId: string;
}

/**
 * PriceCharting "precio global": link, last values per condition (USD + ARS),
 * a small history chart and the tracking state. The server never fetches
 * PriceCharting: the browser extension reads it from the user's own browser.
 */
export function GlobalPriceCard({ catalogItemId }: GlobalPriceCardProps) {
  const { t, i18n } = useTranslation();
  const { data, isLoading, isError } = useGlobalPrice(catalogItemId);

  const series = useMemo<ChartSeries[]>(() => {
    if (!data) return [];
    const groups = new Map<GlobalPriceKey, ChartSeries["points"]>();
    for (const h of data.history) {
      const key = HISTORY_KEY[h.condition];
      if (!key) continue;
      const pts = groups.get(key) ?? [];
      pts.push({
        x: new Date(h.date),
        y: h.price,
        details: [
          `${t("priceWatch.tooltip.currency")}: USD`,
          `${t("priceWatch.tooltip.condition")}: ${t(`globalPrice.conditions.${key}`)}`,
          `${t("priceWatch.tooltip.source")}: PriceCharting`,
          ...(h.previousUrl ? [t("priceWatch.tooltip.previousPage")] : []),
        ],
      });
      groups.set(key, pts);
    }
    return [...groups.entries()].map(([key, points]) => ({
      key,
      label: t(`globalPrice.conditions.${key}`),
      color: COLORS[key],
      axis: "left" as const,
      points,
      format: (v: number) => formatCurrency(v, "USD"),
    }));
  }, [data, t]);

  if (isLoading) return <p role="status">{t("common.loading")}</p>;
  if (isError || !data) {
    return (
      <Card title={t("globalPrice.title")}>
        <p role="alert" className="text-sm text-danger-fg">
          {t("globalPrice.loadError")}
        </p>
      </Card>
    );
  }

  const link = data.url ?? data.link?.url ?? null;
  const values = GLOBAL_PRICE_KEYS.filter((k) => data.latest?.prices?.[k] != null);
  const day = data.latest?.observedAt?.slice(0, 10);

  return (
    <Card title={t("globalPrice.title")} className="flex flex-col gap-3">
      <div data-testid="global-price" data-state={data.state} className="flex flex-col gap-3">
        <p className="text-sm">
          {link ? (
            <ExternalAnchor href={link}>{t("globalPrice.openLink")}</ExternalAnchor>
          ) : (
            <ExternalAnchor href={data.searchUrl}>{t("globalPrice.search")}</ExternalAnchor>
          )}
          {link && (
            <span className="ml-2 text-xs text-content-muted">
              {data.link?.verified ? t("globalPrice.verified") : t("globalPrice.unverified")}
            </span>
          )}
        </p>

        {!data.inWishlist ? (
          <p className="text-sm text-content-muted">{t("globalPrice.notTracked")}</p>
        ) : (
          <p
            className={`text-sm ${data.state === "error" ? "text-danger-fg" : "text-content-muted"}`}
            role={data.state === "error" ? "alert" : "status"}
            data-testid="global-price-state"
          >
            {data.state === "pending" && t("globalPrice.states.pending")}
            {data.state === "verifying" && t("globalPrice.states.verifying")}
            {data.state === "error" &&
              t("globalPrice.states.error", { reason: data.error ?? t("globalPrice.unknownError") })}
            {data.state === "ok" && t("globalPrice.states.ok", { date: day ? formatDate(day, i18n.language) : "" })}
          </p>
        )}

        {values.length > 0 && (
          <table className="w-full max-w-md text-sm">
            <caption className="sr-only">{t("globalPrice.title")}</caption>
            <thead>
              <tr className="text-left text-xs text-content-muted">
                <th scope="col">{t("globalPrice.condition")}</th>
                <th scope="col">{t("globalPrice.price")}</th>
              </tr>
            </thead>
            <tbody>
              {values.map((k) => (
                <tr key={k}>
                  <th scope="row" className="py-0.5 pr-3 text-left font-normal">
                    {t(`globalPrice.conditions.${k}`)}
                  </th>
                  <td>
                    <Money amount={data.latest?.prices?.[k]} currency="USD" date={day} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {series.some((s) => s.points.length > 1) && (
          <D3LineChart series={series} title={t("globalPrice.chartTitle")} height={200} />
        )}
      </div>
    </Card>
  );
}
