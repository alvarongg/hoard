import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { dashboardApi } from "../services/dashboardApi";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import {
  ActivityWidget,
  AlertsWidget,
  MoversWidget,
  QualityWidget,
  ScansWidget,
  SummaryWidget,
  ValueHistoryWidget,
  WishlistWidget,
} from "../components/dashboard/Widgets";
import type { WidgetKey } from "../types/dashboard";

const KEYS: WidgetKey[] = [
  "summary",
  "wishlist",
  "scans",
  "movers",
  "alerts",
  "activity",
  "value-history",
  "quality",
];

function Body({ widget }: { widget: WidgetKey }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["dashboard", "widget", widget],
    queryFn: (): Promise<unknown> => {
      switch (widget) {
        case "summary":
          return dashboardApi.summary();
        case "wishlist":
          return dashboardApi.wishlist();
        case "scans":
          return dashboardApi.scans();
        case "movers":
          return dashboardApi.movers();
        case "alerts":
          return dashboardApi.alerts(true);
        case "activity":
          return dashboardApi.activity();
        case "value-history":
          return dashboardApi.valueHistory();
        default:
          return dashboardApi.quality();
      }
    },
  });
  if (query.isLoading) return <LoadingSpinner />;
  if (query.error || !query.data) {
    return <ErrorMessage message={t("errors.loadFailed")} onRetry={() => void query.refetch()} />;
  }
  const data = query.data as never;
  switch (widget) {
    case "summary":
      return <SummaryWidget full data={data} />;
    case "wishlist":
      return <WishlistWidget full data={data} />;
    case "scans":
      return <ScansWidget full data={data} />;
    case "movers":
      return <MoversWidget full data={data} />;
    case "alerts":
      return <AlertsWidget full data={data} />;
    case "activity":
      return <ActivityWidget full data={data} />;
    case "value-history":
      return <ValueHistoryWidget full data={data} />;
    default:
      return <QualityWidget full data={data} />;
  }
}

/** Full list of one dashboard widget (target of its "ver todo" link). */
export function DashboardWidgetPage() {
  const { t } = useTranslation();
  const { widget } = useParams();
  if (!widget || !KEYS.includes(widget as WidgetKey)) {
    return (
      <main>
        <ErrorMessage message={t("errors.notFound")} />
      </main>
    );
  }
  return (
    <main>
      <Link to="/" className="text-sm text-accent-fg underline">
        ← {t("navigation.home")}
      </Link>
      <h1 className="sr-only">{t("dashboard.fullPage")}</h1>
      <div className="mt-3">
        <Body widget={widget as WidgetKey} />
      </div>
    </main>
  );
}
