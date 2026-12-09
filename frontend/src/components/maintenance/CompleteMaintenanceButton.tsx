import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CompleteArgs } from "../../hooks/useMaintenancePlanner";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import type { MaintenanceMaterial } from "../../types/maintenance";
import { MaterialsList } from "./MaterialsList";

interface CompleteMaintenanceButtonProps {
  scheduleId: string;
  materials: MaintenanceMaterial[] | undefined;
  stockDeductedAt?: string | null;
  label: string;
  ariaLabel?: string;
  onComplete: (args: CompleteArgs) => void;
}

/**
 * "Mark done". With materials not yet deducted it asks first whether to subtract them
 * from the stock; otherwise it completes straight away.
 */
export function CompleteMaintenanceButton({
  scheduleId,
  materials,
  stockDeductedAt,
  label,
  ariaLabel,
  onComplete,
}: CompleteMaintenanceButtonProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const deducted = (materials ?? []).filter((m) => !m.reusable);
  const kept = (materials ?? []).filter((m) => m.reusable);
  const needsAsk = deducted.length > 0 && !stockDeductedAt;

  const finish = (deductStock: boolean) => {
    setAsking(false);
    onComplete({ id: scheduleId, deductStock });
  };

  return (
    <>
      <Button
        requiresWrite
        type="button"
        variant="secondary"
        aria-label={ariaLabel}
        onClick={() => (needsAsk ? setAsking(true) : onComplete(scheduleId))}
      >
        {label}
      </Button>
      {asking && (
        <Modal isOpen onClose={() => setAsking(false)} title={t("maintenance.materials.deductTitle")}>
          <p className="mb-2 text-sm">{t("maintenance.materials.deductQuestion")}</p>
          {deducted.length > 0 && (
            <section aria-labelledby={`${scheduleId}-deduct`} className="mb-2">
              <h3 id={`${scheduleId}-deduct`} className="text-sm font-semibold">{t("maintenance.materials.willDeduct")}</h3>
              <MaterialsList materials={deducted} />
            </section>
          )}
          {kept.length > 0 && (
            <section aria-labelledby={`${scheduleId}-kept`} className="mb-2">
              <h3 id={`${scheduleId}-kept`} className="text-sm font-semibold">{t("maintenance.materials.wontDeduct")}</h3>
              <MaterialsList materials={kept} />
            </section>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" onClick={() => finish(true)}>{t("maintenance.materials.deductYes")}</Button>
            <Button type="button" variant="secondary" onClick={() => finish(false)}>{t("maintenance.materials.deductNo")}</Button>
            <Button type="button" variant="secondary" onClick={() => setAsking(false)}>{t("common.cancel")}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
