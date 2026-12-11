import { useTranslation } from "react-i18next";
import { warrantyStatus } from "../../lib/warranty";
import { Badge } from "../ui/Badge";
import { normalizeRegion } from "../../lib/regions";
import { Input } from "../ui/Input";
import { RegionSelect } from "../ui/RegionSelect";

export interface ItemIdentityValues {
  serialNumber: string;
  lotNumber: string;
  region: string;
  purchaseDate: string;
  warrantyExpiresOn: string;
}

interface ItemIdentityFieldsProps {
  values: ItemIdentityValues;
  onChange: (values: ItemIdentityValues) => void;
}

/** Serial number, lot, region, purchase date and warranty expiry of an owned copy. */
export function ItemIdentityFields({ values, onChange }: ItemIdentityFieldsProps) {
  const { t } = useTranslation();
  const set = (patch: Partial<ItemIdentityValues>) => onChange({ ...values, ...patch });
  const status = warrantyStatus(values.warrantyExpiresOn || null);

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
      <Input
        label={t("itemExtras.identity.serial")}
        value={values.serialNumber}
        maxLength={100}
        onChange={(e) => set({ serialNumber: e.target.value })}
      />
      <Input
        label={t("itemExtras.identity.lot")}
        value={values.lotNumber}
        maxLength={100}
        onChange={(e) => set({ lotNumber: e.target.value })}
      />
      <div className="col-span-full">
        <RegionSelect
          label={t("itemExtras.identity.region")}
          value={normalizeRegion(values.region)}
          onChange={(region) => set({ region })}
        />
      </div>
      <Input
        label={t("itemExtras.identity.purchaseDate")}
        type="date"
        value={values.purchaseDate}
        onChange={(e) => set({ purchaseDate: e.target.value })}
      />
      <div>
        <Input
          label={t("itemExtras.identity.warrantyExpires")}
          type="date"
          value={values.warrantyExpiresOn}
          min={values.purchaseDate || undefined}
          onChange={(e) => set({ warrantyExpiresOn: e.target.value })}
        />
        {status.state !== "none" && status.daysLeft !== null && (
          <p className="mt-1">
            <Badge
              tone={status.state === "active" ? "success" : status.state === "expired" ? "danger" : "warning"}
              label={t(`itemExtras.identity.warranty.${status.state}`, { count: Math.abs(status.daysLeft) })}
            />
          </p>
        )}
      </div>
    </div>
  );
}
