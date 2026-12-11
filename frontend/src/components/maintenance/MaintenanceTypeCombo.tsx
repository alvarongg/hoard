import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useExistingValues } from "../../hooks/useExistingValues";
import {
  MAINTENANCE_TYPE_KEYS, customMaintenanceTypes, maintenanceTypeLabel,
} from "../../lib/maintenanceTypes";
import { ComboBox } from "../ui/ComboBox";

interface MaintenanceTypeComboProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}

/** Maintenance type: fixed suggestions (stable key) + types already used + "Other...". */
export function MaintenanceTypeCombo({ value, onChange, label, disabled }: MaintenanceTypeComboProps) {
  const { t } = useTranslation();
  const fetchExisting = useExistingValues("maintenance_type");
  const fetchCustom = useCallback(
    async () => customMaintenanceTypes(await fetchExisting()),
    [fetchExisting],
  );
  return (
    <ComboBox
      label={label ?? t("maintenance.type")}
      value={value}
      onChange={onChange}
      options={[...MAINTENANCE_TYPE_KEYS]}
      fetchOptions={fetchCustom}
      getLabel={(v) => maintenanceTypeLabel(t, v)}
      maxLength={50}
      disabled={disabled}
    />
  );
}
