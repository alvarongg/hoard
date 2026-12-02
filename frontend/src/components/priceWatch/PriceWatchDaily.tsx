import { useTranslation } from "react-i18next";
import { RowItem, RowList } from "../motion";
import { Badge } from "../ui/shadcn/badge";
import { NativePrice } from "./NativePrice";
import { StockBadge } from "./StockBadge";
import type { DailyStatus, PriceDailyEntry } from "../../types/priceWatch";

const MAX_ROWS = 30;
const VARIANT: Record<DailyStatus, "success" | "secondary" | "warning" | "destructive" | "outline"> = {
  first: "outline",
  changed: "success",
  unchanged: "secondary",
  no_reading: "warning",
  error: "destructive",
};

/** One row per day: a real reading (changed / unchanged) or no reading (never an invented price). */
export function PriceWatchDaily({ entries, assumed = false }: { entries: PriceDailyEntry[]; assumed?: boolean }) {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  const rows = [...entries].reverse().slice(0, MAX_ROWS);
  return (
    <div>
      <h4 className="text-sm font-semibold">{t("priceWatch.daily.title")}</h4>
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{t("priceWatch.daily.title")}</caption>
          <thead>
            <tr className="text-left text-xs text-content-muted">
              <th scope="col">{t("priceWatch.daily.day")}</th>
              <th scope="col">{t("priceWatch.daily.price")}</th>
              <th scope="col">{t("priceWatch.daily.stock")}</th>
              <th scope="col">{t("priceWatch.daily.status")}</th>
            </tr>
          </thead>
          <tbody>
            <RowList count={rows.length}>
{rows.map((e, index) => (
              <RowItem as="tr" key={e.day} index={index} count={rows.length} className="hoard-row">
                <th scope="row" className="py-0.5 pr-3 text-left font-normal">
                  {e.day}
                </th>
                <td>
                  <NativePrice amount={e.price} currency={e.currency} priceUsd={e.priceUsd} priceArs={e.priceArs} assumed={assumed} />
                </td>
                <td>
                  <StockBadge status={e.stockStatus} quantity={e.stockQuantity} />
                </td>
                <td>
                  <Badge variant={VARIANT[e.status]} title={e.error ?? undefined}>
                    {t(`priceWatch.daily.statuses.${e.status}`)}
                  </Badge>
                </td>
              </RowItem>
            ))}
</RowList>
          </tbody>
        </table>
      </div>
    </div>
  );
}
