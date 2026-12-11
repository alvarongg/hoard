import { useTranslation } from "react-i18next";
import { LOCATION_KINDS, locationKindLabel } from "../../lib/locationKinds";
import { ComboBox } from "../ui/ComboBox";

interface LocationKindComboProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Location kind: stable keys shown translated; legacy translated texts map to their key. */
export function LocationKindCombo({ value, onChange, disabled }: LocationKindComboProps) {
  const { t } = useTranslation();
  return (
    <ComboBox
      label={t("locations.kind")}
      value={value}
      onChange={onChange}
      options={[...LOCATION_KINDS]}
      getLabel={(v) => locationKindLabel(t, v)}
      maxLength={30}
      disabled={disabled}
    />
  );
}
