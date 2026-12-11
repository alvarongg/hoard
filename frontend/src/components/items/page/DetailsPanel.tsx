import { useTranslation } from "react-i18next";
import type { ItemEditForm } from "../../../hooks/useItemEditForm";
import { CONDITIONS, CONDITION_KEYS } from "../../../lib/parts";
import type { Authenticity, ItemCondition } from "../../../types/item";
import { useExistingValues } from "../../../hooks/useExistingValues";
import { ComboBox } from "../../ui/ComboBox";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { ItemIdentityFields } from "../ItemIdentityFields";
import { PurchaseSourceSelect } from "../PurchaseSourceSelect";
import { ItemPanel } from "./ItemPanel";

const AUTHENTICITY: Authenticity[] = ["original", "repro", "bootleg"];

interface DetailsPanelProps {
  form: ItemEditForm;
  supplierName?: string | null;
}

/** Main data of the copy: condition, authenticity, edition, source and identity. */
export function DetailsPanel({ form, supplierName }: DetailsPanelProps) {
  const { t } = useTranslation();
  const fetchVariations = useExistingValues("variation");
  return (
    <ItemPanel id="item-details" title={t("itemPage.details")}>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        <Select
          label={t("items.condition")}
          value={form.condition}
          onChange={(e) => form.setCondition(e.target.value as ItemCondition)}
          options={CONDITIONS.map((c) => ({ value: c, label: t(CONDITION_KEYS[c]) }))}
        />
        <Select
          label={t("parts.authenticity.label")}
          value={form.authenticity}
          onChange={(e) => form.setAuthenticity(e.target.value as Authenticity)}
          options={AUTHENTICITY.map((a) => ({ value: a, label: t(`parts.authenticity.${a}`) }))}
        />
        <Input label={t("items.storage")} value={form.storage} onChange={(e) => form.setStorage(e.target.value)} />
        <ComboBox
          label={t("itemPage.edition")}
          value={form.variant}
          onChange={form.setVariant}
          fetchOptions={fetchVariations}
          maxLength={200}
        />
        <Input label={t("items.notes")} value={form.notes} onChange={(e) => form.setNotes(e.target.value)} />
        <div className="md:col-span-2 xl:col-span-1 2xl:col-span-2">
          <PurchaseSourceSelect value={form.source} onChange={form.setSource} />
        </div>
      </div>
      <div className="mt-3">
        <ItemIdentityFields values={form.identity} onChange={form.setIdentity} />
      </div>
      {supplierName && (
        <p className="mt-2 text-sm text-content-muted">
          {t("parts.source.label")}: {supplierName}
        </p>
      )}
    </ItemPanel>
  );
}
