import { formatInterval } from "../lib/intervalLabel";
import { useState } from "react";
import { RowItem, RowList, ListSkeleton } from "../components/motion";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CompleteMaintenanceButton } from "../components/maintenance/CompleteMaintenanceButton";
import { MaintenanceCalendar } from "../components/maintenance/MaintenanceCalendar";
import { BuyShortcuts, LinkCount } from "../components/maintenance/LinkChips";
import { MaterialsList } from "../components/maintenance/MaterialsList";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { useExpiryEvents } from "../hooks/useConsumables";
import { useMaintenancePlanner } from "../hooks/useMaintenancePlanner";
import { monthGrid } from "../lib/dates";
import { formatDate, formatDateMedium } from "../lib/format";
import type { MaintenanceRange, MaintenanceState } from "../types/maintenance";

type View = "list" | "calendar";
const STATES: MaintenanceState[] = ["pending", "overdue", "done"];
const VIEWS: View[] = ["list", "calendar"];

/** Planner of scheduled maintenance: list view and month calendar. */
export function MaintenancePage() {
  const { t, i18n } = useTranslation();
  const now = new Date();
  const [view, setView] = useState<View>("list");
  const [state, setState] = useState<MaintenanceState>("pending");
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });

  const grid = monthGrid(cursor.year, cursor.month);
  const range: MaintenanceRange =
    view === "calendar"
      ? { state: "all", start: grid[0]?.date, end: grid[grid.length - 1]?.date }
      : { state };
  const { data: entries = [], isLoading, isError, complete } = useMaintenancePlanner(range);

  const expiries = useExpiryEvents(
    view === "calendar" ? grid[0]?.date : undefined,
    view === "calendar" ? grid[grid.length - 1]?.date : undefined,
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("maintenance.pageTitle")}</h1>
      <div className="flex flex-wrap gap-4">
        <div role="group" aria-label={t("maintenance.view")} className="flex gap-2">
          {VIEWS.map((v) => (
            <Button
              key={v}
              type="button"
              variant={view === v ? "primary" : "secondary"}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {t(`maintenance.views.${v}`)}
            </Button>
          ))}
        </div>
        {view === "list" ? (
          <div role="group" aria-label={t("maintenance.filter")} className="flex gap-2">
            {STATES.map((s) => (
              <Button
                key={s}
                type="button"
                variant={state === s ? "primary" : "secondary"}
                aria-pressed={state === s}
                onClick={() => setState(s)}
              >
                {t(`maintenance.states.${s}`)}
              </Button>
            ))}
          </div>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => shiftMonth(-1)}>
              {t("common.previous")}
            </Button>
            <Button type="button" variant="secondary" onClick={() => shiftMonth(1)}>
              {t("common.next")}
            </Button>
          </div>
        )}
      </div>
      {isLoading && <ListSkeleton />}
      {isError && <ErrorMessage message={t("common.error")} />}
      {view === "calendar" && !isLoading && (
        <MaintenanceCalendar year={cursor.year} month={cursor.month} entries={entries} expiries={expiries.data} />
      )}
      {view === "list" && !isLoading && entries.length === 0 && <EmptyState title={t("maintenance.empty")} description={t("maintenance.emptyHint")} />}
      {view === "list" && entries.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          <RowList count={entries.length}>
{entries.map((entry, index) => (
            <RowItem
              key={entry.id}
              index={index}
              count={entries.length}
              className={`hoard-row flex flex-wrap items-center gap-3 py-2 text-sm ${entry.isOverdue ? "bg-danger-soft" : ""}`}
            >
              <div className="flex w-full flex-col gap-0.5 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
                <Link
                  className="text-base font-semibold text-accent-fg hover:underline sm:text-sm sm:font-medium"
                  to={
                    entry.collectionId
                      ? `/collections/${entry.collectionId}/items/${entry.collectionItemId}`
                      : "/maintenance"
                  }
                >
                  {entry.itemTitle}
                </Link>
                <span className="font-medium sm:font-normal">{entry.maintenanceType}</span>
              </div>
              <span className="sm:hidden">{formatDateMedium(entry.dueDate, i18n.language)}</span>
              <span className="hidden sm:inline">{formatDate(entry.dueDate, i18n.language)}</span>
              {!entry.isDone && entry.isOverdue && <Badge tone="danger" icon="⚠" label={t("maintenance.overdue")} />}
              {!entry.isDone && !entry.isOverdue && entry.daysUntilDue === 0 && (
                <Badge tone="warning" label={t("maintenance.dueToday")} />
              )}
              {!entry.isDone && !entry.isOverdue && entry.daysUntilDue > 0 && (
                <Badge tone="neutral" label={t("maintenance.dueUpcoming")} />
              )}
              {entry.isDone && <Badge tone="success" label={t("maintenance.done")} />}
              {entry.intervalDays ? <span className="text-content-muted">{formatInterval(t, entry.intervalDays)}</span> : null}
              <MaterialsList materials={entry.materials} />
              <BuyShortcuts links={entry.links} />
              <LinkCount links={entry.links} />
              {!entry.isDone && (
                <CompleteMaintenanceButton
                  scheduleId={entry.id}
                  materials={entry.materials}
                  stockDeductedAt={entry.stockDeductedAt}
                  label={t("maintenance.markDone")}
                  ariaLabel={t("maintenance.markDoneFor", { title: entry.itemTitle })}
                  onComplete={complete.mutate}
                />
              )}
            </RowItem>
          ))}
</RowList>
        </ul>
      )}
    </div>
  );
}
