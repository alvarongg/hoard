import { formatDate, resolveLocale } from "../../lib/format";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ExpiryEvent } from "../../types/consumable";
import type { MaintenanceEntry } from "../../types/maintenance";
import { entryLink, entryTone, expiryLink, expiryTone } from "./calendarEvents";

interface MaintenanceAgendaProps {
  title: string;
  /** ISO dates of the month, in order. */
  days: string[];
  today: string;
  entriesByDate: Map<string, MaintenanceEntry[]>;
  expiriesByDate: Map<string, ExpiryEvent[]>;
}

/** Phone view of the calendar: a readable list of the days of the month that have events. */
export function MaintenanceAgenda({ title, days, today, entriesByDate, expiriesByDate }: MaintenanceAgendaProps) {
  const { t, i18n } = useTranslation();
  const withEvents = days.filter(
    (d) => d === today || (entriesByDate.get(d)?.length ?? 0) + (expiriesByDate.get(d)?.length ?? 0) > 0,
  );
  const hasAnyEvent = days.some(
    (d) => (entriesByDate.get(d)?.length ?? 0) + (expiriesByDate.get(d)?.length ?? 0) > 0,
  );
  const dayLabel = (iso: string) => {
    const weekday = new Date(`${iso}T00:00:00`).toLocaleDateString(resolveLocale(i18n.language), { weekday: "long" });
    return `${weekday}, ${formatDate(iso, i18n.language)}`;
  };

  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-lg font-semibold first-letter:uppercase">{title}</h2>
      {!hasAnyEvent && <p className="text-sm text-content-muted">{t("maintenance.agendaEmpty")}</p>}
      <ol className="flex flex-col gap-3">
        {withEvents.map((d) => (
          <li
            key={d}
            aria-current={d === today ? "date" : undefined}
            className={`rounded-lg border p-3 ${d === today ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
          >
            <h3 className="text-sm font-semibold first-letter:uppercase">
              {dayLabel(d)}
              {d === today && <span className="ml-2 text-xs text-accent-fg">· {t("maintenance.today")}</span>}
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {(entriesByDate.get(d)?.length ?? 0) + (expiriesByDate.get(d)?.length ?? 0) === 0 && (
                <li className="text-sm text-content-muted">{t("maintenance.agendaTodayEmpty")}</li>
              )}
              {(entriesByDate.get(d) ?? []).map((entry) => (
                <li key={entry.id}>
                  <Link to={entryLink(entry)} className={`flex min-h-11 items-center gap-2 rounded px-2 py-1 text-sm ${entryTone(entry)}`}>
                    <span aria-hidden="true">🔧</span>
                    <span className="break-words">
                      {entry.isDone ? `✓ ${t("maintenance.entryDone")}${entry.doneDate && entry.doneDate !== entry.dueDate ? ` (${formatDate(entry.doneDate, i18n.language)})` : ""}: ` : entry.isOverdue ? `${t("maintenance.overdue")}: ` : ""}
                      {entry.itemTitle} · {entry.maintenanceType}
                    </span>
                  </Link>
                </li>
              ))}
              {(expiriesByDate.get(d) ?? []).map((event) => (
                <li key={`exp-${event.consumableId}`}>
                  <Link to={expiryLink(event)} className={`flex min-h-11 items-center gap-2 rounded px-2 py-1 text-sm ${expiryTone(event)}`}>
                    <span aria-hidden="true">{event.status === "expired" ? "⌛" : "⏳"}</span>
                    <span className="break-words">
                      {t(event.status === "expired" ? "maintenance.expiryExpired" : "maintenance.expirySoon", { name: event.name })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
