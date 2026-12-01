import { fetchApi } from "./api";
import type {
  ActivityEvent,
  Dashboard,
  DashboardAlerts,
  DashboardQuality,
  DashboardScans,
  DashboardSummary,
  DashboardWishlist,
  MoversByPeriod,
  ValuePoint,
} from "../types/dashboard";

export const dashboardApi = {
  all: (): Promise<Dashboard> => fetchApi<Dashboard>("/dashboard"),
  summary: (): Promise<DashboardSummary> => fetchApi("/dashboard/summary"),
  wishlist: (): Promise<DashboardWishlist> => fetchApi("/dashboard/wishlist"),
  scans: (): Promise<DashboardScans> => fetchApi("/dashboard/scans"),
  movers: (): Promise<MoversByPeriod> => fetchApi("/dashboard/movers"),
  alerts: (includeDismissed = false): Promise<DashboardAlerts> =>
    fetchApi(`/dashboard/alerts?include_dismissed=${includeDismissed}`),
  activity: (): Promise<ActivityEvent[]> => fetchApi("/dashboard/activity"),
  valueHistory: (): Promise<{ points: ValuePoint[] }> => fetchApi("/dashboard/value-history"),
  quality: (): Promise<DashboardQuality> => fetchApi("/dashboard/quality"),
  dismissAlert: (key: string): Promise<void> =>
    fetchApi<void>("/dashboard/alerts/dismiss", {
      method: "POST",
      body: JSON.stringify({ key }),
    }),
  restoreAlerts: (): Promise<void> =>
    fetchApi<void>("/dashboard/alerts/restore", { method: "POST" }),
};
