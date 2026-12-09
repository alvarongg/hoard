import { formatDateTime } from "../../lib/format";
import { useState } from "react";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Link } from "react-router-dom";
import { useExtensionStatus, usePriceWatchDetail, usePriceWatches } from "../../hooks/usePriceWatches";
import { Money } from "../ui/Money";
import { CurrencyChip } from "./CurrencyChip";
import { NativePrice } from "./NativePrice";
import { MarketplaceLink } from "../ui/MarketplaceTag";
import { Badge } from "../ui/shadcn/badge";
import { Button } from "../ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/shadcn/card";
import { pctChange } from "../../lib/money";
import { formatPercent } from "../../lib/formatPercent";
import { PriceWatchChart } from "./PriceWatchChart";
import { PriceWatchDaily } from "./PriceWatchDaily";
import { RecaptureControls } from "./RecaptureControls";
import { StockBadge } from "./StockBadge";
import { WatchComparison } from "./WatchComparison";
import { WatchEditDialog } from "./WatchEditDialog";
import { VerdictBadge } from "./VerdictBadge";
import type { PriceObservation, PriceWatch, PriceWatchAnalysis } from "../../types/priceWatch";

function pct(value: number | null | undefined): string {
  return formatPercent(value) ?? "—";
}

const STATE_VARIANT = {
  ok: "success",
  due: "secondary",
  pending: "outline",
  error: "destructive",
  paused: "secondary",
} as const;
const STALE_EXTENSION_MINUTES = 15;

function ExtensionHeartbeat() {
  const { t } = useTranslation();
  const { data } = useExtensionStatus();
  if (!data) return null;
  const seen = data.lastSeenAt ?? null;
  const minutes = data.ageMinutes;
  const stale = minutes === null || minutes > STALE_EXTENSION_MINUTES;
  return (
    <p className={`mt-2 text-xs ${stale ? "text-danger-fg" : "text-content-muted"}`} role="status">
      {seen
        ? t(stale ? "priceWatch.extensionStale" : "priceWatch.extensionSeen", { when: formatDateTime(seen), minutes })
        : t("priceWatch.extensionNever")}
    </p>
  );
}

const ACTIVITY_ROWS = 8;

function ActivityLog({ observations }: { observations: PriceObservation[] }) {
  const { t } = useTranslation();
  if (observations.length === 0) return null;
  const rows = [...observations].reverse().slice(0, ACTIVITY_ROWS);
  return (
    <div>
      <h4 className="text-sm font-semibold">{t("priceWatch.activity.title")}</h4>
      <ul className="text-xs text-content-muted">
        {rows.map((o) => (
          <li key={o.id} className={o.ok ? undefined : "text-danger-fg"}>
            {formatDateTime(o.observedAt)} ·{" "}
            {o.ok ? t("priceWatch.activity.read") : t("priceWatch.activity.failed", { reason: o.error ?? "" })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function insufficientMessage(t: TFunction, a: PriceWatchAnalysis | undefined, watch: PriceWatch): string {
  const currency = a?.currency ?? watch.lastCurrency ?? "";
  if (a?.reason === "no_currency") return t("priceWatch.reasons.noCurrency");
  if (a?.reason === "no_fx_rate") return t("priceWatch.reasons.noFxRate", { currency });
  if (a && (a.readings ?? 0) === 0) return t("priceWatch.noReadings");
  return t("priceWatch.reasons.fewReadings", { count: a?.readings ?? 0 });
}

function WatchDetail({ watch }: { watch: PriceWatch }) {
  const { t } = useTranslation();
  const { observations, analysis, daily } = usePriceWatchDetail(watch.id);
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
        <p className="text-sm text-content-muted" role="status">
          {insufficientMessage(t, a, watch)}
        </p>
      )}
      {a?.excludedOtherCurrency ? (
        <p className="text-xs text-content-muted" role="note">
          {t("priceWatch.otherCurrencyExcluded", { count: a.excludedOtherCurrency, currency: a.currency ?? "" })}
        </p>
      ) : null}
      <PriceWatchChart observations={observations.data ?? []} source={watch.domain} />
      <PriceWatchDaily entries={daily.data ?? []} assumed={watch.currencyAssumed} />
      <ActivityLog observations={observations.data ?? []} />
    </div>
  );
}

export function PriceWatchPanel({ wishlistItemId }: { wishlistItemId: string }) {
  const { t } = useTranslation();
  const { list, toggle, edit, check, remove } = usePriceWatches(wishlistItemId);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const extension = useExtensionStatus();
  const watches = list.data ?? [];

  return (
    <Card aria-labelledby="price-watch-title">
      <CardHeader>
        <CardTitle id="price-watch-title">{t("priceWatch.title")}</CardTitle>
        <CardDescription>{t("priceWatch.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {watches.length > 0 && <ExtensionHeartbeat />}
        {watches.length === 0 ? (
          <p className="text-sm text-content-muted">
            {t("priceWatch.empty")} {t("priceWatch.emptyHint")}{" "}
            <Link to="/settings/extension" className="text-accent-fg underline">
              {t("priceWatch.setupExtension")}
            </Link>
          </p>
        ) : (
          <ul className="space-y-3">
            <RowList count={watches.length}>
{watches.map((w, index) => (
              <RowItem key={w.id} index={index} count={watches.length} className="rounded-md border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <MarketplaceLink url={w.url}>{w.domain}</MarketplaceLink>
                    {w.label && <span className="text-xs text-content-muted">{w.label}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {w.lastPrice != null && (
                      <span className="font-semibold">
                        {w.lastCurrency ? (
                          <Money
                            amount={w.lastPrice}
                            currency={w.lastCurrency}
                            date={w.lastCheckedAt?.slice(0, 10)}
                          />
                        ) : (
                          <NativePrice amount={w.lastPrice} currency={null} />
                        )}
                      </span>
                    )}
                    {w.lastStockStatus && w.lastStockStatus !== "unknown" ? (
                      <StockBadge
                        status={w.lastStockStatus}
                        quantity={w.lastStockQuantity}
                        source={w.lastStockSource}
                        reason={w.lastStockReason}
                        showReason
                      />
                    ) : (
                      <>
                        {w.lastInStock === true && <Badge variant="success">{t("priceWatch.inStock")}</Badge>}
                        {w.lastInStock === false && <Badge variant="destructive">{t("priceWatch.outOfStock")}</Badge>}
                      </>
                    )}
                    <Badge variant={STATE_VARIANT[w.scanState]}>{t(`priceWatch.state.${w.scanState}`)}</Badge>
                  </div>
                </div>
                <div className="mt-1">
                  <CurrencyChip
                    watch={w}
                    saving={edit.isPending}
                    onChange={async (currencyOverride) => {
                      await edit.mutateAsync({ id: w.id, patch: { currencyOverride } });
                    }}
                  />
                </div>
                <div className="mt-1">
                  <WatchComparison comparison={w.comparison} compact={openId !== w.id} />
                </div>
                <p className="mt-1 text-xs text-content-muted">
                  {w.lastCheckedAt
                    ? t("priceWatch.lastChecked", { when: formatDateTime(w.lastCheckedAt) })
                    : t("priceWatch.neverChecked")}
                  {w.enabled && w.nextCheckAt && !w.due
                    ? ` · ${t("priceWatch.nextCheck", { when: formatDateTime(w.nextCheckAt) })}`
                    : ""}
                  {w.due && w.enabled ? ` · ${t("priceWatch.dueNext")}` : ""}
                </p>
                {w.lastStatus === "error" && (
                  <p className="mt-1 text-xs text-danger-fg" role="alert">
                    {t("priceWatch.errorReason", { reason: w.lastError ?? t("priceWatch.unknownError") })}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-expanded={openId === w.id}
                    onClick={() => setOpenId(openId === w.id ? null : w.id)}
                  >
                    {openId === w.id ? t("priceWatch.hideHistory") : t("priceWatch.showHistory")}
                  </Button>
                  <Button requiresWrite size="sm" variant="outline" onClick={() => setEditingId(w.id)}>
                    {t("priceWatch.edit.button")}
                  </Button>
                  <Button requiresWrite size="sm" variant="outline" onClick={() => check.mutate(w.id)}>
                    {t("priceWatch.checkNow")}
                  </Button>
                  <Button requiresWrite
                    size="sm"
                    variant="outline"
                    onClick={() => toggle.mutate({ id: w.id, enabled: !w.enabled })}
                  >
                    {w.enabled ? t("priceWatch.pause") : t("priceWatch.resume")}
                  </Button>
                  <Button requiresWrite size="sm" variant="ghost" onClick={() => remove.mutate(w.id)}>
                    {t("common.delete")}
                  </Button>
                </div>
                <div className="mt-2">
                  <RecaptureControls watch={w} onEditUrl={() => setEditingId(w.id)} />
                </div>
                {check.isSuccess && check.variables === w.id && (
                  <p className="mt-1 text-xs text-content-muted" role="status">
                    {t("priceWatch.checkRequested", { minutes: extension.data?.cycleMinutes ?? 5 })}
                  </p>
                )}
                {openId === w.id && <WatchDetail watch={w} />}
                {editingId === w.id && (
                  <WatchEditDialog
                    watch={w}
                    isOpen
                    saving={edit.isPending}
                    onClose={() => setEditingId(null)}
                    onSave={async (patch) => {
                      await edit.mutateAsync({ id: w.id, patch });
                    }}
                  />
                )}
              </RowItem>
            ))}
</RowList>
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
