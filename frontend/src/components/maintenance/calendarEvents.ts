import type { ExpiryEvent } from "../../types/consumable";
import type { MaintenanceEntry } from "../../types/maintenance";

/** Shared styling and links of calendar and agenda events. */
export function entryTone(entry: MaintenanceEntry): string {
  if (entry.isDone) return "bg-success-soft text-success-soft-fg line-through";
  return entry.isOverdue ? "bg-danger-soft text-danger-soft-fg" : "bg-accent-soft text-accent-soft-fg";
}

export function expiryTone(event: ExpiryEvent): string {
  return event.status === "expired"
    ? "border border-dashed border-danger bg-surface text-danger-soft-fg"
    : "border border-dashed border-orange-500 bg-surface text-warning-soft-fg";
}

export function expiryLink(event: ExpiryEvent): string {
  return `/accessories?consumable=${encodeURIComponent(event.name)}`;
}

export function entryLink(entry: MaintenanceEntry): string {
  return entry.collectionId
    ? `/collections/${entry.collectionId}/items/${entry.collectionItemId}`
    : "/maintenance";
}
