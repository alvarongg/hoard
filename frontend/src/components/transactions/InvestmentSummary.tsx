import { useTranslation } from "react-i18next";
import type { ItemInvestment } from "../../types/transaction";
import { Money } from "../ui/Money";

interface InvestmentSummaryProps {
  investment: ItemInvestment;
  /** ISO currency of the item amounts (defaults to USD). */
  currency?: string;
}

/** InvestmentSummary - shows invested / ROI, with null ROI rendered as text. */
export function InvestmentSummary({ investment, currency = "USD" }: InvestmentSummaryProps) {
  const { t } = useTranslation();

  const rows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: t("transactions.investment.realInvested"),
      value: <Money amount={investment.realInvested} currency={currency} />,
    },
    {
      label: t("transactions.investment.totalOutflow"),
      value: <Money amount={investment.totalOutflow} currency={currency} />,
    },
    {
      label: t("transactions.investment.totalInflow"),
      value: <Money amount={investment.totalInflow} currency={currency} />,
    },
    {
      label: t("transactions.investment.roi"),
      value:
        investment.roiPercentage === null
          ? t("transactions.investment.roiUnavailable")
          : `${investment.roiPercentage}%`,
    },
  ];

  return (
    <section aria-labelledby="investment-heading">
      <h3
        id="investment-heading"
        className="mb-2 text-sm font-semibold text-content"
      >
        {t("transactions.investment.title")}
      </h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-content-muted">{row.label}</dt>
            <dd className="text-right font-medium text-content">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
