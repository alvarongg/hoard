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

/** Home: full-width grid of dashboard widgets (one request, `GET /api/dashboard`). */
export function HomePage() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["dashboard", "all"],
    queryFn: dashboardApi.all,
    staleTime: 60 * 1000,
  });

  if (query.isLoading) {
    return (
      <main>
        <LoadingSpinner />
      </main>
    );
  }
  if (query.error || !query.data) {
    return (
      <main>
        <ErrorMessage message={t("errors.loadFailed")} onRetry={() => void query.refetch()} />
      </main>
    );
  }
  const d = query.data;
  return (
    <main>
      <h1 className="text-2xl font-bold text-content">{t("home.welcome")}</h1>
      <p className="mt-1 text-content-muted">{t("home.description")}</p>
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <SummaryWidget data={d.summary} />
        <ValueHistoryWidget data={d.valueHistory} />
        <MoversWidget data={d.movers} />
        <AlertsWidget data={d.alerts} />
        <WishlistWidget data={d.wishlist} />
        <ScansWidget data={d.scans} />
        <ActivityWidget data={d.activity} />
        <QualityWidget data={d.quality} />
      </div>
    </main>
  );
}
