import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLatestPrices, usePriceHistory } from "../../hooks/usePriceHistory";
import { Button } from "../ui/Button";
import { ErrorMessage } from "../ui/ErrorMessage";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { LatestPriceSummary } from "./LatestPriceSummary";
import { PriceHistoryForm } from "./PriceHistoryForm";
import { PriceHistoryTable } from "./PriceHistoryTable";

interface PriceHistorySectionProps {
  catalogItemId: string;
}

export function PriceHistorySection({ catalogItemId }: PriceHistorySectionProps) {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch, create, remove } =
    usePriceHistory(catalogItemId);
  const latest = useLatestPrices(catalogItemId);
  const [showForm, setShowForm] = useState(false);

  return (
    <section aria-label={t("priceHistory.title")} className="mt-8">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          {t("priceHistory.title")}
        </h2>
        <Button onClick={() => setShowForm((s) => !s)}>
          {t("priceHistory.add")}
        </Button>
      </div>

      {showForm && (
        <div className="mt-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
          <PriceHistoryForm
            isLoading={create.isPending}
            onCancel={() => setShowForm(false)}
            onSubmit={(payload) =>
              create.mutate(payload, { onSuccess: () => setShowForm(false) })
            }
          />
        </div>
      )}

      {latest.data && latest.data.length > 0 && (
        <div className="mt-4">
          <LatestPriceSummary entries={latest.data} />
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
          <PriceHistoryTable
            entries={data ?? []}
            onDelete={(entryId) => remove.mutate(entryId)}
          />
        )}
      </div>
    </section>
  );
}
