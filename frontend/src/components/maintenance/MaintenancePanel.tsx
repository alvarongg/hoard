import { useState, type FormEvent } from "react";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import { useMaintenance } from "../../hooks/useCollectorWorkflow";
import { useCompleteMaintenance } from "../../hooks/useMaintenancePlanner";
import { toIsoDate } from "../../lib/dates";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

interface MaintenancePanelProps {
  collectionItemId: string;
}

/** Schedule (optionally recurring) maintenance for an owned copy and see its history. */
export function MaintenancePanel({ collectionItemId }: MaintenancePanelProps) {
  const { t } = useTranslation();
  const { data: schedules = [], create } = useMaintenance(collectionItemId);
  const complete = useCompleteMaintenance();
  const [type, setType] = useState("");
  const [due, setDue] = useState("");
  const [interval, setIntervalDays] = useState("");
  const today = toIsoDate(new Date());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      {
        maintenanceType: type.trim(),
        dueDate: due,
        intervalDays: interval ? Number(interval) : null,
      },
      {
        onSuccess: () => {
          setType("");
          setDue("");
          setIntervalDays("");
        },
      },
    );
  };

  const pending = schedules.filter((s) => !s.isDone);
  const done = schedules.filter((s) => s.isDone);

  return (
    <section aria-labelledby="item-maintenance" className="mt-6 rounded-lg border border-gray-200 p-4">
      <h2 id="item-maintenance" className="mb-3 text-lg font-semibold">
        {t("maintenance.title")}
      </h2>
      <form onSubmit={submit} className="mb-4 grid gap-3 md:grid-cols-4 md:items-end">
        <Input label={t("maintenance.type")} value={type} onChange={(e) => setType(e.target.value)} required />
        <Input label={t("maintenance.dueDate")} type="date" value={due} onChange={(e) => setDue(e.target.value)} required />
        <Input
          label={t("maintenance.intervalDays")}
          type="number"
          min={1}
          value={interval}
          onChange={(e) => setIntervalDays(e.target.value)}
        />
        <Button type="submit" isLoading={create.isPending} disabled={!type.trim() || !due}>
          {t("maintenance.schedule")}
        </Button>
      </form>
      {pending.length === 0 ? (
        <p className="text-sm text-gray-600">{t("maintenance.nonePending")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          <RowList count={pending.length}>
{pending.map((s, index) => (
            <RowItem key={s.id} index={index} count={pending.length} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">{s.maintenanceType}</span>
              <span>{s.dueDate}</span>
              {s.intervalDays ? <span>{t("maintenance.everyDays", { count: s.intervalDays })}</span> : null}
              {s.dueDate < today && <Badge tone="danger" label={t("maintenance.overdue")} icon="⚠" />}
              <Button type="button" variant="secondary" onClick={() => complete.mutate(s.id)}>
                {t("maintenance.markDone")}
              </Button>
            </RowItem>
          ))}
</RowList>
        </ul>
      )}
      {done.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-sm font-semibold">{t("maintenance.history")}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {done.map((s) => (
              <li key={s.id}>
                {s.maintenanceType} · {s.doneDate ?? s.dueDate}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
