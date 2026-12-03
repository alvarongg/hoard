import { useTranslation } from "react-i18next";
import { useLocationTree } from "../../hooks/useLocations";
import { flattenLocations } from "../../lib/consumables";
import { Select } from "../ui/Select";

interface LocationSelectProps {
  value: string;
  onChange: (value: string) => void;
}

/** Optional location from the existing location tree, shown as a full path. */
export function LocationSelect({ value, onChange }: LocationSelectProps) {
  const { t } = useTranslation();
  const { data = [] } = useLocationTree();
  const options = [{ value: "", label: t("consumables.noLocation") }, ...flattenLocations(data)];
  return (
    <Select
      label={t("consumables.location")}
      options={options}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
