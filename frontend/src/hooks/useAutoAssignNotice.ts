import { useSyncExternalStore } from "react";
import {
  getAutoAssignSnapshot,
  subscribeAutoAssign,
} from "../lib/autoAssignNotice";
import type { AutoAssigned } from "../types/autoAssign";

/** The automatic assignments reported by the last API call (empty when none). */
export function useAutoAssignNotice(): AutoAssigned[] {
  return useSyncExternalStore(subscribeAutoAssign, getAutoAssignSnapshot, getAutoAssignSnapshot);
}
