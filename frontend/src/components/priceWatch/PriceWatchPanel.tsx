import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { usePriceWatchDetail, usePriceWatches } from "../../hooks/usePriceWatches";
import { Money } from "../ui/Money";
import { MarketplaceLink } from "../ui/MarketplaceTag";
import { Badge } from "../ui/shadcn/badge";
import { Button } from "../ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/shadcn/card";
import { pctChange } from "../../lib/money";
import { PriceWatchChart } from "./PriceWatchChart";
import { VerdictBadge } from "./VerdictBadge";
import type { PriceWatch } from "../../types/priceWatch";

function pct(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function WatchDetail({ watch }: { watch: PriceWatch }) {
  const { t } = useTranslation();
  const { observations, analysis } = usePriceWatchDetail(watch.id);
  const a = analysis.data;
  const lastObs = [...(observations.data ?? [])].reverse().find((o) => o.ok);
  const first = (observations.data ?? []).find((o) => o.ok);
  const nominal =
    first && lastObs && first.price != null && lastObs.price != null
      ? pctChange(Number(first.price), Number(lastObs.price))
      : null;

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      {a && a.verdict !== "insufficient_data" ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <VerdictBadge verdict={a.verdict} />
          <span>USD {pct(a.pctUsd)}</span>
          <span>ARS {pct(a.pctArs)}</span>
          {nominal !== null && (
            <span className="text-content-muted">
              {t("priceWatch.nominal")} {pct(nominal)}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-content-muted">{t("priceWatch.needMoreReadings")}</p>
      )}
      <PriceWatchChart observations={observations.data ?? []} />
    </div>
  );
}

export function PriceWatchPanel({ wishlistItemId }: { wishlistItemId: string }) {
  const { t } = useTranslation();
  const { list, toggle, check, remove } = usePriceWatches(wishlistItemId);
  const [openId, setOpenId] = useState<string | null>(null);
  const watches = list.data ?? [];

  return (
    <Card aria-labelledby="price-watch-title">
      <CardHeader>
        <CardTitle id="price-watch-title">{t("priceWatch.title")}</CardTitle>
        <CardDescription>{t("priceWatch.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {watches.length === 0 ? (
          <p className="text-sm text-content-muted">
            {t("priceWatch.empty")}{" "}
            <Link to="/settings/extension" className="text-accent underline">
              {t("priceWatch.setupExtension")}
            </Link>
          </p>
        ) : (
          <ul className="space-y-3">
            {watches.map((w) => (
              <li key={w.id} className="rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <MarketplaceLink url={w.url}>{w.domain}</MarketplaceLink>
                  <div className="flex flex-wrap items-center gap-2">
                    {w.lastPrice != null && w.lastCurrency && (
                      <span className="font-semibold">
                        <Money
                          amount={w.lastPrice}
                          currency={w.lastCurrency}
                          date={w.lastCheckedAt?.slice(0, 10)}
                        />
                      </span>
                    )}
                    {w.lastInStock === true && <Badge variant="success">{t("priceWatch.inStock")}</Badge>}
                    {w.lastInStock === false && <Badge variant="destructive">{t("priceWatch.outOfStock")}</Badge>}
                    {w.lastStatus === "error" && (
                      <Badge variant="warning" title={w.lastError ?? undefined}>
                        {t("priceWatch.readError")}
                      </Badge>
                    )}
                    {!w.enabled && <Badge variant="secondary">{t("priceWatch.paused")}</Badge>}
                  </div>
                </div>
                <p className="mt-1 text-xs text-content-muted">
                  {w.lastCheckedAt
                    ? t("priceWatch.lastChecked", { when: new Date(w.lastCheckedAt).toLocaleString() })
                    : t("priceWatch.neverChecked")}
                  {w.due && w.enabled ? ` · ${t("priceWatch.dueNext")}` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-expanded={openId === w.id}
                    onClick={() => setOpenId(openId === w.id ? null : w.id)}
                  >
                    {openId === w.id ? t("priceWatch.hideHistory") : t("priceWatch.showHistory")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => check.mutate(w.id)}>
                    {t("priceWatch.checkNow")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggle.mutate({ id: w.id, enabled: !w.enabled })}
                  >
                    {w.enabled ? t("priceWatch.pause") : t("priceWatch.resume")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(w.id)}>
                    {t("common.delete")}
                  </Button>
                </div>
                {openId === w.id && <WatchDetail watch={w} />}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
