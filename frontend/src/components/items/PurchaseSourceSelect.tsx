import { useId, useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { useSuppliers } from "../../hooks/useSuppliers";
import { marketplaceById, type MarketplaceId } from "../../lib/marketplace";
import { PURCHASE_SOURCES, type PurchaseSource } from "../../types/item";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { SelectControl } from "../ui/Select";

export interface PurchaseSourceValue {
  purchaseSource?: PurchaseSource;
  supplierId?: string | null;
  acquisitionSource?: string;
}

interface PurchaseSourceSelectProps {
  value: PurchaseSourceValue;
  onChange: (value: PurchaseSourceValue) => void;
}

const MARKETPLACE_OF: Partial<Record<PurchaseSource, MarketplaceId>> = {
  mercadolibre: "mercadolibre",
  ebay: "ebay",
  amazon: "amazon",
  zenmarket: "zenmarket",
  facebook_marketplace: "marketplace",
};

const FIXED_LABELS: Record<PurchaseSource, string> = {
  mercadolibre: "Mercado Libre",
  ebay: "eBay",
  amazon: "Amazon",
  zenmarket: "ZenMarket",
  facebook_marketplace: "Facebook Marketplace",
  physical_store: "",
  fair: "",
  gift: "",
  other: "",
};

function toSelectValue(v: PurchaseSourceValue): string {
  if (v.supplierId) return `supplier:${v.supplierId}`;
  if (v.purchaseSource) return `fixed:${v.purchaseSource}`;
  return "";
}

/** Purchase source: active suppliers + fixed options (marketplaces get their tag colours). */
export function PurchaseSourceSelect({ value, onChange }: PurchaseSourceSelectProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const id = useId();
  const suppliers = useSuppliers({ isActive: true });
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fixedNames = new Set(
    PURCHASE_SOURCES.map((s) => FIXED_LABELS[s].toLowerCase()).filter(Boolean),
  );
  const own = (suppliers.data ?? []).filter((s) => !fixedNames.has(s.name.toLowerCase()));
  const fixedLabel = (s: PurchaseSource) => FIXED_LABELS[s] || t(`parts.source.${s}`);
  const mp = value.purchaseSource ? MARKETPLACE_OF[value.purchaseSource] : undefined;
  const info = mp ? marketplaceById(mp) : null;

  const select = (raw: string) => {
    if (raw.startsWith("supplier:")) onChange({ supplierId: raw.slice(9) });
    else if (raw.startsWith("fixed:")) onChange({ purchaseSource: raw.slice(6) as PurchaseSource });
    else onChange({});
  };

  const quickAdd = () => {
    const name = newName.trim();
    if (!name) {
      setError(t("parts.source.nameRequired"));
      return;
    }
    setError(null);
    suppliers.create.mutate(
      { name, type: "online" },
      {
        onSuccess: (s) => {
          onChange({ supplierId: s.id });
          setNewName("");
          setAdding(false);
        },
        onError: () => setError(t("parts.source.addError")),
      },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium text-content">
          {t("parts.source.label")}
        </label>
        <div className="flex items-center gap-2">
          <SelectControl
            id={id}
            value={toSelectValue(value)}
            onChange={(e) => select(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">{t("parts.source.none")}</option>
            {own.length > 0 && (
              <optgroup label={t("parts.source.suppliers")}>
                {own.map((s) => (
                  <option key={s.id} value={`supplier:${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={t("parts.source.fixed")}>
              {PURCHASE_SOURCES.map((s) => (
                <option key={s} value={`fixed:${s}`}>
                  {fixedLabel(s)}
                </option>
              ))}
            </optgroup>
          </SelectControl>
          {info && (
            <span
              data-marketplace={info.id}
              className="rounded px-1.5 py-0.5 text-xs font-semibold"
              style={{ backgroundColor: info.bg, color: info.fg, border: `1px solid ${info.border}` }}
            >
              {info.label}
            </span>
          )}
        </div>
      </div>

      {value.purchaseSource === "other" && (
        <Input
          label={t("parts.source.otherLabel")}
          value={value.acquisitionSource ?? ""}
          maxLength={200}
          onChange={(e) => onChange({ ...value, acquisitionSource: e.target.value })}
        />
      )}

      {adding ? (
        <div className="flex flex-wrap items-end gap-2">
          <Input
            label={t("parts.source.newSupplier")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            error={error ?? undefined}
          />
          <Button requiresWrite type="button" onClick={quickAdd} isLoading={suppliers.create.isPending}>
            {t("common.save")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setAdding(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
          type="button"
          className="self-start text-sm text-accent-fg underline"
          onClick={() => setAdding(true)}
        >
          {t("parts.source.quickAdd")}
        </button>
      )}
    </div>
  );
}
