import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { useTrashSettings } from "../../hooks/useTrash";

/** Admin form: how many days deleted items are kept (0 = until emptied by hand). */
export function TrashRetention() {
  const { t } = useTranslation();
  const { data, update } = useTrashSettings();
  const [days, setDays] = useState("30");

  useEffect(() => {
    if (data) setDays(String(data.retentionDays));
  }, [data]);

  const valid = /^\d+$/.test(days) && Number(days) <= 3650;

  return (
    <form
      className="mt-8 flex max-w-md flex-col gap-2 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) update.mutate({ retentionDays: Number(days) });
      }}
    >
      <h2 className="text-lg font-semibold">{t("trash.retention.title")}</h2>
      <Input
        label={t("trash.retention.days")}
        type="number"
        min="0"
        max="3650"
        value={days}
        onChange={(e) => setDays(e.target.value)}
        error={valid ? undefined : t("trash.retention.invalid")}
      />
      <p className="text-sm text-content-muted">{t("trash.retention.hint")}</p>
      <div>
        <Button requiresWrite type="submit" disabled={!valid || update.isPending}>
          {t("common.save")}
        </Button>
      </div>
      {update.isSuccess && (
        <p role="status" className="text-sm text-success-fg">{t("trash.retention.saved")}</p>
      )}
    </form>
  );
}
