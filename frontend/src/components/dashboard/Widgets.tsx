import { useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDate } from "../../lib/format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "../ui/shadcn/badge";
import { VerdictBadge } from "../priceWatch/VerdictBadge";
import { dashboardApi } from "../../services/dashboardApi";
import { AnimatedStat } from "../motion";
import { DashboardWidget, EmptyLine } from "./DashboardWidget";
import { Sparkline } from "./Sparkline";
import { ValueHistoryChart } from "./ValueHistoryChart";
import { ars, money, pct, usd, when } from "./format";
import type {
  ActivityEvent,
  DashboardAlert,
  DashboardQuality,
  DashboardScans,
  DashboardSummary,
  DashboardWishlist,
  Mover,
  MoversByPeriod,
  QualityEntry,
  ValuePoint,
  WishlistOffer,
} from "../../types/dashboard";

interface WidgetProps {
  /** Full page: show every row and hide the "ver todo" link. */
  full?: boolean;
}

const COMPACT = 5;
const link = "text-accent-fg underline hover:text-accent-hover";
const to = (key: string, full?: boolean) => (full ? undefined : `/dashboard/${key}`);

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-content-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold">{children}</dd>
    </div>
  );
}

// -- 1. Resumen -----------------------------------------------------------------

export function SummaryWidget({ data, full }: WidgetProps & { data: DashboardSummary }) {
  const { t } = useTranslation();
  const gain = data.gainPct;
  const goals = data.collections.filter((c) => c.goal);
  const rows = full ? data.collections : goals.slice(0, COMPACT);
  return (
    <DashboardWidget widget="summary" title={t("dashboard.summary.title")} seeAllTo={to("summary", full)} className="lg:col-span-2">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label={t("dashboard.summary.items")}>
          <AnimatedStat text={String(data.itemsOwned)} value={data.itemsOwned} />
        </Stat>
        <Stat label={t("dashboard.summary.collections")}>
          <AnimatedStat text={String(data.collectionsCount)} value={data.collectionsCount} />
        </Stat>
        <Stat label={t("dashboard.summary.paid")}>
          {usd(data.paidUsd)}
          <span className="block text-xs font-normal text-content-muted">{ars(data.paidArs)}</span>
        </Stat>
        <Stat label={t("dashboard.summary.value")}>
          {usd(data.valueUsd)}
          <span className="block text-xs font-normal text-content-muted">{ars(data.valueArs)}</span>
        </Stat>
      </dl>
      <p className="mt-3 text-sm">
        {t("dashboard.summary.gain")}:{" "}
        <strong className={gain === null || data.paidUnknown > 0 ? "text-content-muted" : gain >= 0 ? "text-success-fg" : "text-danger-fg"}>{pct(gain)}</strong>
        {data.paidUnknown > 0 && (
          <span className="ml-2 text-warning-fg" role="note">
            {t("dashboard.summary.paidUnknown", { count: data.paidUnknown })}
          </span>
        )}
      </p>
      <p className="mt-1 text-xs text-content-muted">
        {t("dashboard.summary.sources", {
          pc: data.valueSources.pricecharting ?? 0,
          obs: data.valueSources.observed ?? 0,
          paid: data.valueSources.paid ?? 0,
        })}
      </p>
      {rows.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-sm font-medium">{t("dashboard.summary.goals")}</h3>
          <ul className="space-y-2">
            {rows.map((c) => (
              <li key={c.id} className="text-sm">
                <div className="flex justify-between gap-2">
                  <Link to={`/collections/${c.id}`} className={link}>
                    {c.name}
                  </Link>
                  <span className="text-content-muted">
                    {c.goal ? `${c.items} / ${c.goal}` : t("dashboard.summary.noGoal", { count: c.items })}
                  </span>
                </div>
                {c.completionPct !== null && (
                  <progress
                    className="mt-1 h-2 w-full"
                    max={100}
                    value={Math.round(c.completionPct)}
                    aria-label={t("dashboard.summary.completion", { name: c.name })}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </DashboardWidget>
  );
}

// -- 2. Wishlist ------------------------------------------------------------------

function OfferRow({ o }: { o: WishlistOffer }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <Link to={`/wishlist/${o.id}`} className={link}>
        {o.title}
      </Link>
      <span>
        <strong>{money(o.price, o.currency)}</strong>{" "}
        <Badge variant="outline">{o.shop}</Badge>{" "}
        <span className="text-xs text-content-muted">
          {o.inStock === false ? t("dashboard.wishlist.noStock") : t("dashboard.wishlist.stock")} ·{" "}
          {t("dashboard.wishlist.target", { value: money(o.maxPrice, o.maxCurrency) })}
          {o.overPct !== undefined && ` (${pct(o.overPct, 0)})`}
        </span>
      </span>
    </li>
  );
}

export function WishlistWidget({ data, full }: WidgetProps & { data: DashboardWishlist }) {
  const { t } = useTranslation();
  const n = full ? Infinity : COMPACT;
  return (
    <DashboardWidget widget="wishlist" title={t("dashboard.wishlist.title")} seeAllTo={to("wishlist", full)}>
      <dl className="grid grid-cols-3 gap-3">
        <Stat label={t("dashboard.wishlist.count")}>{data.count}</Stat>
        <Stat label={t("dashboard.wishlist.budget")}>{usd(data.budgetUsd)}</Stat>
        <Stat label={t("dashboard.wishlist.underTarget")}>{data.underTargetCount}</Stat>
      </dl>
      <h3 className="mb-1 mt-4 text-sm font-medium">{t("dashboard.wishlist.offers")}</h3>
      {data.underTarget.length === 0 ? (
        <EmptyLine>{t("dashboard.wishlist.noOffers")}</EmptyLine>
      ) : (
        <ul className="space-y-1">{data.underTarget.slice(0, n).map((o) => <OfferRow key={o.id} o={o} />)}</ul>
      )}
      {data.closest.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-sm font-medium">{t("dashboard.wishlist.closest")}</h3>
          <ul className="space-y-1">{data.closest.slice(0, n).map((o) => <OfferRow key={o.id} o={o} />)}</ul>
        </>
      )}
      {data.recent.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-sm font-medium">{t("dashboard.wishlist.recent")}</h3>
          <ul className="space-y-1 text-sm">
            {data.recent.slice(0, n).map((r) => (
              <li key={r.id}>
                <Link to={`/wishlist/${r.id}`} className={link}>
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.ownedOtherEditionCount > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-sm font-medium">{t("dashboard.wishlist.otherEdition")}</h3>
          <ul className="space-y-1 text-sm">
            {data.ownedOtherEdition.slice(0, n).map((r) => (
              <li key={r.id}>
                <Link to={`/wishlist/${r.id}`} className={link}>
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </DashboardWidget>
  );
}

// -- 3. Últimos escaneados ---------------------------------------------------------

export function ScansWidget({ data, full }: WidgetProps & { data: DashboardScans }) {
  const { t, i18n } = useTranslation();
  const rows = full ? data.latest : data.latest.slice(0, COMPACT);
  return (
    <DashboardWidget widget="scans" title={t("dashboard.scans.title")} seeAllTo={to("scans", full)}>
      {data.errors.length > 0 && (
        <ul className="mb-3 space-y-1" aria-label={t("dashboard.scans.errors")}>
          {data.errors.slice(0, full ? undefined : 3).map((e) => (
            <li key={e.watchId} className="text-sm">
              <Badge variant={e.needsAttention ? "destructive" : "warning"}>
                {e.needsAttention ? t("dashboard.scans.attention") : t("dashboard.scans.error")}
              </Badge>{" "}
              <Link to={`/wishlist`} className={link}>
                {e.title}
              </Link>{" "}
              <span className="text-content-muted">
                {e.shop}: {e.error}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rows.length === 0 ? (
        <EmptyLine>{t("dashboard.scans.empty")}</EmptyLine>
      ) : (
        <ul className="space-y-1">
          {rows.map((s) => (
            <li key={s.observationId} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="min-w-0 truncate">
                {s.title} <Badge variant="outline">{s.shop}</Badge>
              </span>
              <span className="text-xs text-content-muted">
                {when(s.at, i18n.language)} ·{" "}
                {s.ok ? (
                  <strong className="text-content">{money(s.price, s.currency)}</strong>
                ) : (
                  <span className="text-danger-fg">{t("dashboard.scans.error")}</span>
                )}
                {s.stockChange && (
                  <>
                    {" · "}
                    {s.stockChange === "in_stock"
                      ? t("dashboard.scans.backInStock")
                      : t("dashboard.scans.outOfStock")}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-content-muted">
        {data.nextCheck
          ? t("dashboard.scans.next", {
              title: data.nextCheck.title,
              when: when(data.nextCheck.dueAt, i18n.language),
            })
          : t("dashboard.scans.noNext")}
      </p>
    </DashboardWidget>
  );
}

// -- 4. Movimientos de precio ---------------------------------------------------------

function MoverRow({ m, link: href }: { m: Mover; link: string }) {
  const { t } = useTranslation();
  const tone = (m.pctUsd ?? 0) > 0 ? "up" : (m.pctUsd ?? 0) < 0 ? "down" : "flat";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      <span className="min-w-0 truncate">
        <Link to={href} className={link}>
          {m.title}
        </Link>
        {m.shop && <span className="ml-1 text-xs text-content-muted">{m.shop}</span>}
      </span>
      <span className="flex items-center gap-2">
        <Sparkline
          values={m.spark}
          tone={tone}
          label={t("dashboard.movers.spark", { from: usd(m.fromUsd), to: usd(m.toUsd) })}
        />
        <span className="text-right">
          <strong>{pct(m.pctUsd)}</strong> <span className="text-xs text-content-muted">USD</span>
          <span className="block text-xs text-content-muted">{pct(m.pctArs)} ARS</span>
        </span>
        <VerdictBadge verdict={m.verdict} />
      </span>
    </li>
  );
}

function MoverList({
  title,
  rows,
  href,
  n,
}: {
  title: string;
  rows: Mover[];
  href: (m: Mover) => string;
  n: number;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-content-muted">{title}</h4>
      {rows.length === 0 ? (
        <EmptyLine>{t("dashboard.movers.none")}</EmptyLine>
      ) : (
        <ul className="space-y-2">{rows.slice(0, n).map((m) => <MoverRow key={`${m.id}-${m.shop ?? ""}`} m={m} link={href(m)} />)}</ul>
      )}
    </div>
  );
}

const PERIODS = ["7", "30", "90"] as const;

export function MoversWidget({ data, full }: WidgetProps & { data: MoversByPeriod }) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>("30");
  const cur = data[period];
  const n = full ? Infinity : COMPACT;
  const picker = (
    <div role="group" aria-label={t("dashboard.movers.period")} className="flex gap-1">
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={period === p}
          onClick={() => setPeriod(p)}
          className={`rounded border px-2 py-0.5 text-xs ${
            period === p ? "border-accent bg-accent text-white" : "border-border"
          }`}
        >
          {t("dashboard.movers.days", { count: Number(p) })}
        </button>
      ))}
    </div>
  );
  const wishHref = (m: Mover) => `/wishlist/${m.id}`;
  const ownedHref = (m: Mover) => `/collections/${m.collectionId ?? ""}/items/${m.id}`;
  return (
    <DashboardWidget widget="movers"
      title={t("dashboard.movers.title")}
      seeAllTo={to("movers", full)}
      actions={picker}
      className="lg:col-span-2"
    >
      {!cur ? (
        <EmptyLine>{t("dashboard.movers.none")}</EmptyLine>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div role="group" aria-label={t("dashboard.movers.wishlist")} className="space-y-4">
            <h3 className="text-sm font-medium">{t("dashboard.movers.wishlist")}</h3>
            <MoverList title={t("dashboard.movers.drops")} rows={cur.wishlist.drops} href={wishHref} n={n} />
            <MoverList title={t("dashboard.movers.rises")} rows={cur.wishlist.rises} href={wishHref} n={n} />
          </div>
          <div role="group" aria-label={t("dashboard.movers.owned")} className="space-y-4">
            <h3 className="text-sm font-medium">{t("dashboard.movers.owned")}</h3>
            <MoverList title={t("dashboard.movers.drops")} rows={cur.owned.drops} href={ownedHref} n={n} />
            <MoverList title={t("dashboard.movers.rises")} rows={cur.owned.rises} href={ownedHref} n={n} />
          </div>
        </div>
      )}
    </DashboardWidget>
  );
}

// -- 5. Alertas --------------------------------------------------------------------------

export function AlertsWidget({ data, full }: WidgetProps & { data: { items: DashboardAlert[]; count: number } }) {
  const canWrite = useCanWrite();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const dismiss = useMutation({ mutationFn: dashboardApi.dismissAlert, onSuccess: refresh });
  const restore = useMutation({ mutationFn: dashboardApi.restoreAlerts, onSuccess: refresh });
  const rows = full ? data.items : data.items.slice(0, COMPACT);
  const text = (a: DashboardAlert): string => {
    switch (a.kind) {
      case "under_target":
        return t("dashboard.alerts.underTarget", {
          title: a.title,
          price: money(a.price, a.currency),
          target: money(a.target, a.targetCurrency),
          shop: a.shop,
        });
      case "warranty_expiring":
        return t("dashboard.alerts.warranty", {
          title: a.title,
          date: formatDate(a.expiresOn),
          count: a.daysLeft ?? 0,
        });
      case "back_in_stock":
        return t("dashboard.alerts.backInStock", { title: a.title, shop: a.shop });
      case "new_low":
        return t("dashboard.alerts.newLow", { title: a.title, price: money(a.price, a.currency), shop: a.shop });
      default:
        return t("dashboard.alerts.failing", { title: a.title, shop: a.shop, count: a.streak ?? 3 });
    }
  };
  return (
    <DashboardWidget widget="alerts"
      title={`${t("dashboard.alerts.title")}${data.count > 0 ? ` (${data.count})` : ""}`}
      seeAllTo={to("alerts", full)}
      actions={
        full ? (
          <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")} type="button" className="text-sm text-accent-fg underline" onClick={() => restore.mutate()}>
            {t("dashboard.alerts.restore")}
          </button>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <EmptyLine>{t("dashboard.alerts.empty")}</EmptyLine>
      ) : (
        <ul className="space-y-2">
          {rows.map((a) => (
            <li key={a.key} className="flex items-start justify-between gap-2 text-sm">
              <span>
                <Badge variant={a.kind === "watch_failing" || a.kind === "warranty_expiring" ? "warning" : a.kind === "back_in_stock" ? "secondary" : "success"}>
                  {t(`dashboard.alerts.kind.${a.kind}`)}
                </Badge>{" "}
                <Link
                  to={
                    a.kind === "warranty_expiring"
                      ? `/collections/${a.collectionId}/items/${a.itemId}`
                      : `/wishlist/${a.wishlistItemId}`
                  }
                  className={link}
                >
                  {text(a)}
                </Link>
                <span className="ml-2 text-xs text-content-muted">{when(a.at, i18n.language)}</span>
              </span>
              {!a.dismissed && (
                <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
                  type="button"
                  className="shrink-0 rounded border border-border px-2 py-0.5 text-xs hover:bg-surface-muted"
                  onClick={() => dismiss.mutate(a.key)}
                  aria-label={t("dashboard.alerts.dismissOne", { title: a.title })}
                >
                  {t("dashboard.alerts.dismiss")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </DashboardWidget>
  );
}

// -- 6. Actividad ----------------------------------------------------------------------------

export function ActivityWidget({ data, full }: WidgetProps & { data: ActivityEvent[] }) {
  const { t, i18n } = useTranslation();
  const rows = full ? data : data.slice(0, 8);
  return (
    <DashboardWidget widget="activity" title={t("dashboard.activity.title")} seeAllTo={to("activity", full)}>
      {rows.length === 0 ? (
        <EmptyLine>{t("dashboard.activity.empty")}</EmptyLine>
      ) : (
        <ul className="space-y-1">
          {rows.map((e, i) => (
            <li key={`${e.kind}-${e.itemId}-${i}`} className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span>
                <Badge variant="outline">{t(`dashboard.activity.kind.${e.kind}`)}</Badge>{" "}
                {e.itemId ? (
                  <Link to={`/collections/${e.collectionId}/items/${e.itemId}`} className={link}>
                    {e.title}
                  </Link>
                ) : (
                  e.title
                )}
              </span>
              <span className="text-xs text-content-muted">{when(e.at, i18n.language)}</span>
            </li>
          ))}
        </ul>
      )}
    </DashboardWidget>
  );
}

// -- 7. Valor en el tiempo ----------------------------------------------------------------------

export function ValueHistoryWidget({ data, full }: WidgetProps & { data: { points: ValuePoint[] } }) {
  const { t } = useTranslation();
  const [currency, setCurrency] = useState<"USD" | "ARS">("USD");
  const toggle = (
    <div role="group" aria-label={t("dashboard.valueChart.currency")} className="flex gap-1">
      {(["USD", "ARS"] as const).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={currency === c}
          onClick={() => setCurrency(c)}
          className={`rounded border px-2 py-0.5 text-xs ${
            currency === c ? "border-accent bg-accent text-white" : "border-border"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
  return (
    <DashboardWidget widget="value-history"
      title={t("dashboard.valueChart.title")}
      seeAllTo={to("value-history", full)}
      actions={toggle}
      className="lg:col-span-2 2xl:row-span-2"
    >
      {data.points.length === 0 ? (
        <EmptyLine>{t("dashboard.valueChart.empty")}</EmptyLine>
      ) : (
        <ValueHistoryChart points={data.points} currency={currency} />
      )}
    </DashboardWidget>
  );
}

// -- 8. Calidad de datos ---------------------------------------------------------------------------

function QualityBlock({
  title,
  count,
  rows,
  href,
}: {
  title: string;
  count: number;
  rows: QualityEntry[];
  href: (r: QualityEntry) => string;
}) {
  return (
    <div>
      <h3 className="text-sm font-medium">
        {title} <Badge variant={count > 0 ? "warning" : "success"}>{count}</Badge>
      </h3>
      <ul className="mt-1 space-y-0.5 text-sm">
        {rows.map((r) => (
          <li key={r.id}>
            <Link to={href(r)} className={link}>
              {r.title}
            </Link>
            {r.catalogName && <span className="ml-1 text-xs text-content-muted">{r.catalogName}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function QualityWidget({ data, full }: WidgetProps & { data: DashboardQuality }) {
  const { t } = useTranslation();
  const n = full ? Infinity : COMPACT;
  return (
    <DashboardWidget widget="quality" title={t("dashboard.quality.title")} seeAllTo={to("quality", full)}>
      <div className="space-y-4">
        <QualityBlock
          title={t("dashboard.quality.noPhoto")}
          count={data.noPhotoCount}
          rows={data.noPhoto.slice(0, n)}
          href={(r) => `/collections/${r.collectionId ?? ""}/items/${r.id}`}
        />
        <QualityBlock
          title={t("dashboard.quality.edited")}
          count={data.editedCatalogCount}
          rows={data.editedCatalog.slice(0, n)}
          href={(r) => `/catalogs/${r.catalogId ?? ""}/items/${r.id}`}
        />
        {data.unverifiedCount !== null && (
          <QualityBlock
            title={t("dashboard.quality.unverified")}
            count={data.unverifiedCount}
            rows={data.unverified.slice(0, n)}
            href={(r) => `/catalogs/${r.catalogId ?? ""}/items/${r.id}`}
          />
        )}
      </div>
    </DashboardWidget>
  );
}

