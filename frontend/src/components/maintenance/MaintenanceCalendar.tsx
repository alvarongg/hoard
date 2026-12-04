import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { monthGrid, toIsoDate } from "../../lib/dates";
import { MaintenanceAgenda } from "./MaintenanceAgenda";
import { useIsPhone } from "../../hooks/useMediaQuery";

import type { ExpiryEvent } from "../../types/consumable";
import type { MaintenanceEntry } from "../../types/maintenance";

interface MaintenanceCalendarProps {
  year: number;
  month: number; // 0-based
  entries: MaintenanceEntry[];
  /** Consumable expiry dates, drawn as a different kind of event than the tasks. */
  expiries?: ExpiryEvent[];
}

const DAY_MS = 86400000;
const REFERENCE_MONDAY = new Date(2024, 0, 1);

export function entryTone(entry: MaintenanceEntry): string {
  if (entry.isDone) return "bg-success-soft text-success-soft-fg line-through";
  return entry.isOverdue ? "bg-danger-soft text-danger-soft-fg" : "bg-accent-soft text-accent-soft-fg";
}

function entryTitle(entry: MaintenanceEntry): string {
  const materials = (entry.materials ?? []).map((m) => `${m.name} × ${m.quantity} ${m.unit}`);
  return [`${entry.itemTitle} · ${entry.maintenanceType}`, ...materials].join("\n");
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

/** Month grid: each day lists the maintenance due that day (overdue in red). */
export function MaintenanceCalendar({ year, month, entries, expiries = [] }: MaintenanceCalendarProps) {
  const { t, i18n } = useTranslation();
  const cells = monthGrid(year, month);
  const today = toIsoDate(new Date());
  const isPhone = useIsPhone();
  const byDate = new Map<string, MaintenanceEntry[]>();
  for (const entry of entries) {
    byDate.set(entry.dueDate, [...(byDate.get(entry.dueDate) ?? []), entry]);
  }
  const expiriesByDate = new Map<string, ExpiryEvent[]>();
  for (const event of expiries) {
    expiriesByDate.set(event.expiresOn, [...(expiriesByDate.get(event.expiresOn) ?? []), event]);
  }
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(REFERENCE_MONDAY.getTime() + i * DAY_MS).toLocaleDateString(i18n.language, {
      weekday: "short",
    }),
  );
  const title = new Date(year, month, 1).toLocaleDateString(i18n.language, {
    month: "long",
    year: "numeric",
  });

  if (isPhone) {
    return (
    <MaintenanceAgenda
      title={title}
      days={cells.filter((c) => c.inMonth).map((c) => c.date)}
      today={today}
      entriesByDate={byDate}
      expiriesByDate={expiriesByDate}
    />
    );
  }
  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <caption className="mb-2 text-left text-lg font-semibold capitalize">{title}</caption>
      <thead>
        <tr>
          {weekdays.map((day) => (
            <th key={day} scope="col" className="border border-border p-1 text-center">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: cells.length / 7 }, (_, week) => (
          <tr key={week}>
            {cells.slice(week * 7, week * 7 + 7).map((cell) => (
              <td
                key={cell.date}
                aria-current={cell.date === today ? "date" : undefined}
                className={`h-24 border border-border p-1 align-top ${cell.inMonth ? "" : "bg-surface-muted text-content-muted"} ${cell.date === today ? "bg-accent-soft ring-2 ring-inset ring-accent" : ""}`}
              >
                <span className={`block text-xs ${cell.date === today ? "font-bold text-accent-fg" : ""}`}>
                  {Number(cell.date.slice(8))}
                  {cell.date === today && <span className="sr-only"> ({t("maintenance.today")})</span>}
                </span>
                <ul className="flex flex-col gap-0.5">
                  {(byDate.get(cell.date) ?? []).map((entry) => (
                    <li key={entry.id}>
                      <Link
                        to={entryLink(entry)}
                        className={`block truncate rounded px-1 text-xs ${entryTone(entry)}`}
                        title={entryTitle(entry)}
                      >
                        {entry.isOverdue && !entry.isDone ? `${t("maintenance.overdue")}: ` : ""}
                        {entry.itemTitle} · {entry.maintenanceType}
                        {(entry.materials?.length ?? 0) > 0 && (
                          <span>
                            {" "}
                            <span aria-hidden="true">{entry.hasShortage ? "⚠" : "▣"}{entry.materials.length}</span>
                            <span className="sr-only">
                              {t(entry.hasShortage ? "maintenance.materials.countShort" : "maintenance.materials.count", {
                                count: entry.materials.length,
                              })}
                            </span>
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                  {(expiriesByDate.get(cell.date) ?? []).map((event) => (
                    <li key={`exp-${event.consumableId}`}>
                      <Link
                        to={expiryLink(event)}
                        className={`block truncate rounded px-1 text-xs ${expiryTone(event)}`}
                        title={t("maintenance.expiryEventTitle", { name: event.name })}
                      >
                        <span aria-hidden="true">{event.status === "expired" ? "⌛" : "⏳"} </span>
                        {t(event.status === "expired" ? "maintenance.expiryExpired" : "maintenance.expirySoon", { name: event.name })}
                      </Link>
                    </li>
                  ))}
                </ul>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
