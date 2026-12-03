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
  const needsAsk = (materials?.length ?? 0) > 0 && !stockDeductedAt;

  const finish = (deductStock: boolean) => {
    setAsking(false);
    onComplete({ id: scheduleId, deductStock });
  };

  return (
    <>
      <Button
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
          <MaterialsList materials={materials} />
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
