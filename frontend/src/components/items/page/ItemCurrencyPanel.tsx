import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CollectionItem, CollectionItemUpdate } from "../../../types/item";
import { Button } from "../../ui/Button";
import { CurrencyChangeField } from "../../ui/CurrencyChangeField";
import { ItemPanel } from "./ItemPanel";

interface ItemCurrencyPanelProps {
  item: CollectionItem;
  onSave: (data: CollectionItemUpdate, done: () => void) => void;
  isSaving: boolean;
}

/** Fixes the currency of the purchase price and of the current value of the copy. */
export function ItemCurrencyPanel({ item, onSave, isSaving }: ItemCurrencyPanelProps) {
  const { t } = useTranslation();
  const [purchaseCurrency, setPurchaseCurrency] = useState(item.purchaseCurrency);
  const [purchasePrice, setPurchasePrice] = useState<number | undefined>(undefined);
  const [valueCurrency, setValueCurrency] = useState(item.currentValueCurrency ?? "USD");
  const [saved, setSaved] = useState(false);

  const dirty =
    purchaseCurrency !== item.purchaseCurrency ||
    valueCurrency !== (item.currentValueCurrency ?? "USD");

  const save = () => {
    const payload: CollectionItemUpdate = {
      purchaseCurrency,
      currentValueCurrency: valueCurrency,
    };
    if (purchasePrice !== undefined) payload.purchasePrice = purchasePrice;
    setSaved(false);
    onSave(payload, () => {
      setPurchasePrice(undefined);
      setSaved(true);
    });
  };

  return (
    <ItemPanel id="item-currency" title={t("currencyChange.title")}>
      <div className="flex flex-col gap-3">
        <CurrencyChangeField
          id="item-purchase-currency"
          label={t("currencyChange.purchase")}
          currency={purchaseCurrency}
          amount={item.purchasePrice}
          onChange={({ currency, amount }) => {
            setPurchaseCurrency(currency);
            setPurchasePrice(amount !== undefined && amount !== item.purchasePrice ? amount : undefined);
          }}
        />
        <CurrencyChangeField
          id="item-value-currency"
          label={t("currencyChange.value")}
          currency={valueCurrency}
          onChange={({ currency }) => setValueCurrency(currency)}
        />
        <div className="flex items-center gap-3">
          <Button type="button" requiresWrite disabled={!dirty} isLoading={isSaving} onClick={save}>
            {t("common.save")}
          </Button>
          {saved && (
            <p role="status" className="text-sm text-content-muted">
              {t("currencyChange.saved")}
            </p>
          )}
        </div>
      </div>
    </ItemPanel>
  );
}
