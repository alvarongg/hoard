import { useTranslation } from "react-i18next";
import type { ItemInvestment } from "../../types/transaction";
import { PercentValue } from "../ui/PercentValue";
import { Money } from "../ui/Money";

interface InvestmentSummaryProps {
  investment: ItemInvestment;
  /** ISO currency of the item amounts (defaults to the investment's own currency). */
  currency?: string;
}

/** InvestmentSummary - shows invested / ROI, with null ROI rendered as text. */
export function InvestmentSummary({ investment, currency }: InvestmentSummaryProps) {
  const { t } = useTranslation();
  const money = currency ?? investment.currency ?? "USD";

  const rows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: t("transactions.investment.realInvested"),
      value: <Money amount={investment.realInvested} currency={money} />,
    },
    {
      label: t("transactions.investment.totalOutflow"),
      value: <Money amount={investment.totalOutflow} currency={money} />,
    },
    {
      label: t("transactions.investment.totalInflow"),
      value: <Money amount={investment.totalInflow} currency={money} />,
    },
    {
      label: t("transactions.investment.roi"),
      value: (
        <PercentValue
          value={investment.roiPercentage}
          unavailable={t("transactions.investment.roiUnavailable")}
        />
      ),
    },
  ];

  return (
    <section aria-labelledby="investment-heading">
      {investment.incomplete && (
        <p role="status" className="mb-1 text-xs text-warning-fg">
          {t("transactions.investment.incomplete")}
        </p>
      )}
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
