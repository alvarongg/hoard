import { useTranslation } from "react-i18next";
import { formatDate } from "../../../lib/format";
import type { CollectionItem, CollectionItemUpdate } from "../../../types/item";
import { GlobalPriceCard } from "../../priceHistory/GlobalPriceCard";
import { PriceChartingUrlEditor } from "../../priceHistory/PriceChartingUrlEditor";
import { ItemTransactionsSection } from "../../transactions/ItemTransactionsSection";
import { Money } from "../../ui/Money";
import { ItemCurrencyPanel } from "./ItemCurrencyPanel";
import { ItemColumn, ItemPanel } from "./ItemPanel";

interface PricesTabProps {
  item: CollectionItem;
  onSave: (data: CollectionItemUpdate, done: () => void) => void;
  isSaving: boolean;
}

/** Purchase, market value (PriceCharting) and transactions / ROI of the copy. */
export function PricesTab({ item, onSave, isSaving }: PricesTabProps) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <ItemColumn>
        <ItemPanel id="item-purchase" title={t("itemTabs.purchase")}>
          {item.purchasePrice == null ? (
            <p className="text-sm text-content-muted">{t("itemTabs.noPurchase")}</p>
          ) : (
            <p className="text-sm">
              {t("itemTabs.paid")}: <Money amount={item.purchasePrice} currency={item.purchaseCurrency} />
              {item.purchaseDate ? ` · ${formatDate(item.purchaseDate)}` : ""}
            </p>
          )}
        </ItemPanel>
        <ItemCurrencyPanel item={item} onSave={onSave} isSaving={isSaving} />
        <GlobalPriceCard catalogItemId={item.catalogItemId} />
        <PriceChartingUrlEditor kind="collection" targetId={item.id} />
      </ItemColumn>
      <ItemPanel id="item-transactions" title={t("transactions.title")}>
        <ItemTransactionsSection collectionItemId={item.id} currency={item.purchaseCurrency} />
      </ItemPanel>
    </div>
  );
}
