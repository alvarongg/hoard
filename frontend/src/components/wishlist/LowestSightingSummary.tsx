import { formatDate } from "../../lib/format";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatCurrency } from "../../lib/money";
import { PopOnChange } from "../motion";
import { NativePrice } from "../priceWatch/NativePrice";
import { StockBadge } from "../priceWatch/StockBadge";
import { conditionLabelKey } from "../priceWatch/WatchComparison";
import { Badge } from "../ui/shadcn/badge";
import type { StockStatus } from "../../types/priceWatch";
import type { LowestSighting, WishlistItem } from "../../types/wishlist";

export const PRICECHARTING_FAVICON = "/pricecharting-favicon.svg";
const OUT_OF_STOCK = "out_of_stock";
const VERDICT_ARROW = { below: "▼", above: "▲", match: "≈" } as const;

interface Props {
  item: WishlistItem;
  /** Compact: list rows (no store/date lines). */
  compact?: boolean;
}

function SightingState({ sighting }: { sighting: LowestSighting }) {
  const { t } = useTranslation();
  const parts: string[] = [];
  if (sighting.condition) parts.push(t(`priceWatch.condition.conditions.${sighting.condition}`));
  if (sighting.completeness) parts.push(t(`priceWatch.condition.completenessOptions.${sighting.completeness}`));
  return (
    <span className="text-xs text-content-muted">
      {parts.length > 0 ? parts.join(" · ") : t("wishlist.lowest.noState")}
    </span>
  );
}

function PercentChip({ sighting }: { sighting: LowestSighting }) {
  const { t } = useTranslation();
  const cmp = sighting.comparison;
  if (!cmp || cmp.pct == null || !cmp.verdict) return null;
  const variant = cmp.verdict === "below" ? "success" : cmp.verdict === "above" ? "destructive" : "secondary";
  return (
    <Badge variant={variant} role="status">
      <span aria-hidden="true" className="mr-1">{VERDICT_ARROW[cmp.verdict]}</span>
      {t("wishlist.lowest.vsPriceCharting", { pct: Math.abs(cmp.pct).toFixed(1) })}
    </Badge>
  );
}

function SightingBlock({ item, sighting, compact }: { item: WishlistItem; sighting: LowestSighting; compact: boolean }) {
  const { t } = useTranslation();
  const store = sighting.store ?? sighting.domain ?? "";
  const soldOut = sighting.stock === OUT_OF_STOCK;
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-xs font-medium text-content-muted">{t("wishlist.lowest.title")}</span>
      <PopOnChange trigger={`${sighting.price}-${sighting.currency ?? ""}`}>
        <Link
          to={`/wishlist/${item.id}`}
          aria-label={t("wishlist.lowest.viewWatch", { store })}
          className="whitespace-nowrap rounded font-semibold text-content hover:underline focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <NativePrice
            amount={sighting.price}
            currency={sighting.currency}
            priceUsd={sighting.priceUsd}
            assumed={sighting.currencyAssumed}
          />
        </Link>
      </PopOnChange>
      <SightingState sighting={sighting} />
      <StockBadge status={sighting.stock as StockStatus | null} quantity={sighting.stockQuantity} />
      {soldOut && <span className="text-xs text-content-muted">{t("wishlist.lowest.allOut")}</span>}
      <PercentChip sighting={sighting} />
      {!compact && (
        <span className="text-xs text-content-muted">
          {store}
          {sighting.readAt && ` · ${t("wishlist.lowest.readOn", { date: formatDate(sighting.readAt) })}`}
        </span>
      )}
    </div>
  );
}

function ReferenceBlock({ item }: { item: WishlistItem }) {
  const { t } = useTranslation();
  const ref = item.pricechartingReference;
  if (!ref) return null;
  const condition = t(conditionLabelKey(ref.condition));
  const price = formatCurrency(ref.price, ref.currency);
  const label = t("wishlist.lowest.pcOnlyAria", { price, condition });
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex items-center gap-1.5" title={t("wishlist.lowest.pcOnly")} aria-label={label} role="group">
        <img src={PRICECHARTING_FAVICON} alt={t("wishlist.lowest.pcIconAlt")} width={16} height={16} />
        <span className="whitespace-nowrap font-semibold">{price}</span>
      </span>
      <span className="text-xs text-content-muted">{condition} · {t("wishlist.lowest.pcOnly")}</span>
    </div>
  );
}

/** Lowest sighted shop price with its state, or the PriceCharting reference when never sighted. */
export function LowestSightingSummary({ item, compact = false }: Props) {
  if (item.lowestSighting) return <SightingBlock item={item} sighting={item.lowestSighting} compact={compact} />;
  if (item.pricechartingReference) return <ReferenceBlock item={item} />;
  return null;
}
