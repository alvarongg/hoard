import { fetchApi } from "./api";
import type { NotificationSummary } from "../types/notification";

export const notificationsApi = {
  summary: (): Promise<NotificationSummary> => fetchApi<NotificationSummary>("/notifications"),
};
