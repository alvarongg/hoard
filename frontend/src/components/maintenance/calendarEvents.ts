import type { ExpiryEvent } from "../../types/consumable";
import type { MaintenanceEntry } from "../../types/maintenance";

/** Shared styling and links of calendar and agenda events. */
export function entryTone(entry: MaintenanceEntry): string {
  if (entry.isDone) return "border border-success bg-surface text-content";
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

/** Day an entry is drawn on: a done task sits on the day it was done, not on its planned date. */
export function entryDate(entry: MaintenanceEntry): string {
  return entry.isDone && entry.doneDate ? entry.doneDate : entry.dueDate;
}

/** Groups entries by the day they are drawn on. */
export function groupEntriesByDate(entries: MaintenanceEntry[]): Map<string, MaintenanceEntry[]> {
  const byDate = new Map<string, MaintenanceEntry[]>();
  for (const entry of entries) {
    const date = entryDate(entry);
    byDate.set(date, [...(byDate.get(date) ?? []), entry]);
  }
  return byDate;
}

/** Text prefix (icon + word, never colour alone): done, overdue, or next occurrence of a recurring task. */
export function entryPrefix(entry: MaintenanceEntry, t: (key: string) => string): string {
  if (entry.isDone) return `✓ ${t("maintenance.entryDone")}: `;
  if (entry.isOverdue) return `${t("maintenance.overdue")}: `;
  if (entry.intervalDays) return `↻ ${t("maintenance.entryNext")}: `;
  return "";
}
