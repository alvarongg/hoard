import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useItemInvestment, useTransactions } from "../../hooks/useTransactions";
import { Button } from "../ui/Button";
import { ErrorMessage } from "../ui/ErrorMessage";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { InvestmentSummary } from "./InvestmentSummary";
import { TransactionForm } from "./TransactionForm";
import { TransactionList } from "./TransactionList";

interface ItemTransactionsSectionProps {
  collectionItemId: string;
  /** Currency of the item (used for investment amounts when there are no transactions). */
  currency?: string;
}

export function ItemTransactionsSection({ collectionItemId, currency }: ItemTransactionsSectionProps) {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch, create, remove } =
    useTransactions(collectionItemId);
  const investment = useItemInvestment(collectionItemId);
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <Button requiresWrite onClick={() => setShowForm((s) => !s)}>
          {t("transactions.add")}
        </Button>
      </div>

      {showForm && (
        <div className="mt-3 rounded-lg border border-border p-4">
          <TransactionForm
            isLoading={create.isPending}
            onCancel={() => setShowForm(false)}
            onSubmit={(payload) =>
              create.mutate(payload, { onSuccess: () => setShowForm(false) })
            }
          />
        </div>
      )}

      {investment.data && (
        <div className="mt-4">
          <InvestmentSummary
            investment={investment.data}
            currency={data?.[0]?.currency ?? currency}
          />
        </div>
      )}

      <div className="mt-4">
        {isLoading && <LoadingSpinner />}
        {error && (
          <ErrorMessage
            message={t("errors.loadFailed")}
            onRetry={() => refetch()}
          />
        )}
        {!isLoading && !error && (
          <TransactionList
            transactions={data ?? []}
            onDelete={(id) => remove.mutate(id)}
          />
        )}
      </div>
    </div>
  );
}
