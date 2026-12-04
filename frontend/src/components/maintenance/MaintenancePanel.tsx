import { formatInterval } from "../../lib/intervalLabel";
import { useState, type FormEvent } from "react";
import { RowItem, RowList } from "../motion";
import { useTranslation } from "react-i18next";
import { formatDate } from "../../lib/format";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useMaintenance } from "../../hooks/useCollectorWorkflow";
import { useCompleteMaintenance } from "../../hooks/useMaintenancePlanner";
import { toIsoDate } from "../../lib/dates";
import { Badge } from "../ui/Badge";
import { MutationError } from "../ui/MutationError";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import type { MaterialInput } from "../../types/maintenance";
import { CompleteMaintenanceButton } from "./CompleteMaintenanceButton";
import { MaterialsList } from "./MaterialsList";
import { MaterialsPicker } from "./MaterialsPicker";

interface MaintenancePanelProps {
  collectionItemId: string;
}

/** Schedule (optionally recurring) maintenance for an owned copy and see its history. */
export function MaintenancePanel({ collectionItemId }: MaintenancePanelProps) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const { data: schedules = [], create } = useMaintenance(collectionItemId);
  const complete = useCompleteMaintenance();
  const [type, setType] = useState("");
  const [due, setDue] = useState("");
  const [interval, setIntervalDays] = useState("");
  const [materials, setMaterials] = useState<MaterialInput[]>([]);
  const today = toIsoDate(new Date());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      {
        maintenanceType: type.trim(),
        dueDate: due,
        intervalDays: interval ? Number(interval) : null,
        materials,
      },
      {
        onSuccess: () => {
          setType("");
          setDue("");
          setIntervalDays("");
          setMaterials([]);
        },
      },
    );
  };

  const pending = schedules.filter((s) => !s.isDone);
  const done = schedules.filter((s) => s.isDone);

  return (
    <section aria-labelledby="item-maintenance" className="mt-6 rounded-lg border border-border p-4">
      <h2 id="item-maintenance" className="mb-3 text-lg font-semibold">
        {t("maintenance.title")}
      </h2>
      {canWrite && (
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
        <Button requiresWrite type="submit" isLoading={create.isPending} disabled={!type.trim() || !due}>
          {t("maintenance.schedule")}
        </Button>
        <div className="md:col-span-4">
          <MaterialsPicker value={materials} onChange={setMaterials} />
        </div>
      </form>
      )}
      <MutationError error={create.error ?? complete.error} />
      {pending.length === 0 ? (
        <p className="text-sm text-content-muted">{t("maintenance.nonePending")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          <RowList count={pending.length}>
{pending.map((s, index) => (
            <RowItem key={s.id} index={index} count={pending.length} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">{s.maintenanceType}</span>
              <span>{formatDate(s.dueDate)}</span>
              {s.intervalDays ? <span>{formatInterval(t, s.intervalDays)}</span> : null}
              {s.dueDate < today && <Badge tone="danger" label={t("maintenance.overdue")} icon="⚠" />}
              <MaterialsList materials={s.materials} />
              <CompleteMaintenanceButton
                scheduleId={s.id}
                materials={s.materials}
                stockDeductedAt={s.stockDeductedAt}
                label={t("maintenance.markDone")}
                onComplete={complete.mutate}
              />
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
                {s.maintenanceType} · {formatDate(s.doneDate ?? s.dueDate)}
                {s.stockDeductedAt ? ` · ${t("maintenance.materials.deducted")}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
