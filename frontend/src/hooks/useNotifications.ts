import { useQuery } from "@tanstack/react-query";
import { notificationsApi } from "../services/notificationsApi";

const REFRESH_MS = 5 * 60 * 1000;

/** Reminders computed by the backend (overdue loans, upcoming maintenance). */
export function useNotifications() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: notificationsApi.summary,
    refetchInterval: REFRESH_MS,
  });
}
