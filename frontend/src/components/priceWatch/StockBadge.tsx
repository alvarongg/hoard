import { useTranslation } from "react-i18next";
import { Badge } from "../ui/shadcn/badge";
import { PopOnChange } from "../motion";
import type { StockSource, StockStatus } from "../../types/priceWatch";

type BadgeVariant = "success" | "warning" | "destructive" | "secondary" | "outline";

const VARIANT: Record<Exclude<StockStatus, "unknown">, BadgeVariant> = {
  in_stock: "success",
  low: "warning",
  last_one: "warning",
  out_of_stock: "destructive",
  preorder: "secondary",
};

interface StockBadgeProps {
  status?: StockStatus | null;
  quantity?: number | null;
  source?: StockSource | null;
  reason?: string | null;
  /** Show why it was detected ("text: only 2 left") under the badge. */
  showReason?: boolean;
}

/** Text explaining where a stock reading came from, e.g. "text: only 2 left". */
function useStockReason(source?: StockSource | null, reason?: string | null): string {
  const { t } = useTranslation();
  if (!reason) return "";
  return source ? `${t(`priceWatch.stock.source.${source}`)}: ${reason}` : reason;
}

export function StockBadge({ status, quantity, source, reason, showReason = false }: StockBadgeProps) {
  const { t } = useTranslation();
  const why = useStockReason(source, reason);
  if (!status || status === "unknown") return null;
  const label =
    quantity != null && status !== "out_of_stock"
      ? t("priceWatch.stock.withQuantity", { status: t(`priceWatch.stock.status.${status}`), count: quantity })
      : t(`priceWatch.stock.status.${status}`);
  return (
    <span className="inline-flex flex-col items-start">
      <PopOnChange trigger={`${status}-${quantity ?? ""}`}>
        <Badge variant={VARIANT[status]} title={why || undefined}>
          {label}
        </Badge>
      </PopOnChange>
      {showReason && why && <span className="text-xs text-content-muted">{t("priceWatch.stock.detected", { why })}</span>}
    </span>
  );
}
