import { formatDate } from "../../../lib/format";
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { Button } from "../../../components/ui/shadcn/button";
import { D3LineChart, type ChartSeries } from "../../../components/charts/D3LineChart";
import { useAuth } from "../../../hooks/useAuth";
import { fxApi } from "../../../services/fxApi";
import { formatCurrency } from "../../../lib/money";
import { FX_RATE_TYPES } from "../../../types/fx";
import { FxManualCard } from "../FxManualCard";

export function FxTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const latest = useQuery({ queryKey: ["fx", "latest"], queryFn: fxApi.latest });
  const rateType = latest.data?.settings.rateType ?? "blue";
  const series = useQuery({
    queryKey: ["fx", "chart", rateType],
    queryFn: () => fxApi.series(rateType, 365),
    enabled: latest.isSuccess,
  });
  const refresh = useMutation({
    mutationFn: () => fxApi.refresh(true),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fx"] }),
  });

  const chart = useMemo<ChartSeries[]>(() => {
    const side = latest.data?.settings.side ?? "sell";
    const points = (series.data ?? [])
      .filter((p) => p[side] != null)
      .map((p) => ({ x: new Date(p.date), y: Number(p[side]) }));
    return [
      {
        key: "rate",
        label: t(`fx.types.${rateType}`),
        color: "#2563eb",
        axis: "left",
        format: (v) => formatCurrency(v, "ARS"),
        points,
      },
    ];
  }, [series.data, latest.data, rateType, t]);

  return (
    <div className="space-y-4">
      <FxManualCard isAdmin={user?.role === "admin"} />
      <Card>
        <CardHeader>
          <CardTitle>{t("fx.title")}</CardTitle>
          <CardDescription>{t("fx.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div
            className="overflow-x-auto rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            role="region"
            aria-label={t("fx.title")}
            tabIndex={0}
          >
            <table className="w-full min-w-[26rem] whitespace-nowrap text-left text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-1 pr-4">{t("fx.rateType")}</th>
                  <th className="py-1 pr-4">{t("fx.buy")}</th>
                  <th className="py-1 pr-4">{t("fx.sell")}</th>
                  <th className="py-1">{t("fx.date")}</th>
                </tr>
              </thead>
              <tbody>
                {FX_RATE_TYPES.filter((r) => latest.data?.rates[r]).map((r) => {
                  const v = latest.data?.rates[r];
                  return (
                    <tr key={r} className={r === rateType ? "font-semibold" : undefined}>
                      <td className="py-1 pr-4">{t(`fx.types.${r}`)}</td>
                      <td className="py-1 pr-4">{v?.buy != null ? formatCurrency(v.buy, "ARS") : "—"}</td>
                      <td className="py-1 pr-4">{v?.sell != null ? formatCurrency(v.sell, "ARS") : "—"}</td>
                      <td className="whitespace-nowrap py-1">{v?.date ? formatDate(v.date) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-content-muted sm:hidden">{t("fx.scrollHint")}</p>
          {user?.role === "admin" &&
            latest.data?.settings.onlineProvider !== "off" &&
            !latest.data?.offline && (
            <Button requiresWrite variant="outline" size="sm" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
              {refresh.isPending ? t("fx.refreshing") : t("fx.refresh")}
            </Button>
          )}
          {refresh.isError && (
            <p role="alert" className="text-sm text-danger-fg">
              {t("fx.refreshError")}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("fx.chartTitle", { type: t(`fx.types.${rateType}`) })}</CardTitle>
        </CardHeader>
        <CardContent>
          {chart[0]?.points.length ? (
            <D3LineChart series={chart} title={t("fx.chartTitle", { type: t(`fx.types.${rateType}`) })} />
          ) : (
            <p className="text-sm text-content-muted">{t("fx.noData")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
