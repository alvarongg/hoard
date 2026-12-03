import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CUSTOM_UNIT, UNIT_GROUPS, UNIT_GROUP_ORDER, isKnownUnit } from "../../lib/consumableUnits";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

interface UnitSelectProps {
  value: string;
  onChange: (value: string) => void;
}

/** Common units grouped by family (count, mass, volume, length) plus a free "other...". */
export function UnitSelect({ value, onChange }: UnitSelectProps) {
  const { t } = useTranslation();
  const [custom, setCustom] = useState(() => value !== "" && !isKnownUnit(value));
  const options = UNIT_GROUP_ORDER.flatMap((group) =>
    UNIT_GROUPS[group].map((unit) => ({
      value: unit,
      label: t(`consumables.units.${unit}`, { defaultValue: unit }),
      group: t(`consumables.unitGroups.${group}`),
    })),
  );
  options.push({ value: CUSTOM_UNIT, label: t("consumables.customUnit"), group: t("consumables.categoryGroups.other") });

  const select = (next: string) => {
    if (next === CUSTOM_UNIT) {
      setCustom(true);
      onChange("");
      return;
    }
    setCustom(false);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <Select label={t("consumables.unit")} options={options} value={custom ? CUSTOM_UNIT : value} onChange={(e) => select(e.target.value)} />
      {custom && (
        <Input label={t("consumables.customUnitName")} value={value} maxLength={30} onChange={(e) => onChange(e.target.value)} required />
      )}
    </div>
  );
}
