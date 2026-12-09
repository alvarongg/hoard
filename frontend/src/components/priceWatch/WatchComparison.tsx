import { useTranslation } from "react-i18next";
import { formatCurrency } from "../../lib/money";
import { FadeIn } from "../motion";
import { Badge } from "../ui/shadcn/badge";
import type { ComparisonVerdict, WatchComparison as Comparison } from "../../types/priceWatch";

/** The PriceCharting anchor of the item's URL editor (see PriceChartingUrlEditor). */
const PRICECHARTING_EDITOR_HREF = "#pcu-wishlist";

const VERDICT_STYLE: Record<ComparisonVerdict, { variant: "success" | "destructive" | "secondary"; arrow: string }> = {
  below: { variant: "success", arrow: "▼" },
  above: { variant: "destructive", arrow: "▲" },
  match: { variant: "secondary", arrow: "≈" },
};

/** snake_case price key -> the camelCase key of the globalPrice.conditions labels. */
export function conditionLabelKey(key: string | null): string {
  const camel = (key ?? "").replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());
  return `globalPrice.conditions.${camel}`;
}

interface WatchComparisonProps {
  comparison: Comparison | null | undefined;
  /** Compact: only the chip (watch list rows). */
  compact?: boolean;
}

/** Says how the shop price compares with PriceCharting for the condition chosen for this shop. */
export function WatchComparison({ comparison, compact = false }: WatchComparisonProps) {
  const { t } = useTranslation();
  if (!comparison || comparison.status === "not_applicable") return null;
  const condition = comparison.key ? t(conditionLabelKey(comparison.key)) : "";

  if (comparison.status !== "ok" || !comparison.verdict) {
    if (compact && comparison.status === "no_condition") return null;
    return (
      <p className="text-xs text-content-muted" role="status" data-comparison={comparison.status}>
        {t(`priceWatch.compare.${comparison.status}`, {
          condition,
          currency: comparison.webCurrency ?? "",
        })}
        {comparison.status === "no_reference" && (
          <>
            {" "}
            <a href={PRICECHARTING_EDITOR_HREF} className="text-accent-fg underline">
              {t("priceWatch.compare.editUrl")}
            </a>
          </>
        )}
      </p>
    );
  }

  const { variant, arrow } = VERDICT_STYLE[comparison.verdict];
  const reference = formatCurrency(comparison.referencePrice ?? 0, "USD");
  const text = t(`priceWatch.compare.verdict.${comparison.verdict}`, {
    pct: Math.abs(comparison.pct ?? 0).toFixed(1),
    condition,
    price: reference,
    tolerance: comparison.tolerancePct,
  });
  return (
    <FadeIn>
      <div className="flex flex-wrap items-center gap-2" data-verdict={comparison.verdict}>
        <Badge variant={variant} role="status">
          <span aria-hidden="true" className="mr-1">{arrow}</span>
          {text}
        </Badge>
        {!compact && comparison.referenceDate && (
          <span className={`text-xs ${comparison.referenceStale ? "text-warning-fg" : "text-content-muted"}`}>
            {t(comparison.referenceStale ? "priceWatch.compare.referenceStale" : "priceWatch.compare.referenceOn", {
              date: comparison.referenceDate,
              days: comparison.referenceAgeDays ?? 0,
            })}
          </span>
        )}
        {!compact && comparison.currencyAssumed && (
          <span className="text-xs text-content-muted">
            {t("priceWatch.compare.assumedCurrency", { currency: comparison.webCurrency ?? "" })}
          </span>
        )}
      </div>
    </FadeIn>
  );
}
