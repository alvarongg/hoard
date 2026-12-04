import { useState } from "react";
import { RowItem, RowList, ListSkeleton } from "../components/motion";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDate } from "../lib/format";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { useLoans } from "../hooks/useLoans";
import type { LoanEntry, LoanFilter } from "../types/loan";

const FILTERS: LoanFilter[] = ["active", "overdue", "returned"];

function StatusBadge({ loan }: { loan: LoanEntry }) {
  const { t, i18n } = useTranslation();
  if (loan.isOverdue) {
    return <Badge tone="danger" icon="⚠" label={t("loans.overdueDays", { count: loan.daysOverdue })} />;
  }
  if (loan.status === "returned") {
    return <Badge tone="success" label={t("loans.returnedOn", { date: loan.returnedAt ? formatDate(loan.returnedAt, i18n.language) : "" })} />;
  }
  return <Badge tone="neutral" label={t("loans.onLoan")} />;
}

/** Everything lent out right now, overdue loans highlighted, plus returned history. */
export function LoansPage() {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<LoanFilter>("active");
  const { data: loans = [], isLoading, isError, markReturned } = useLoans(filter);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("loans.pageTitle")}</h1>
      <div role="group" aria-label={t("loans.filter")} className="flex gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f}
            type="button"
            variant={filter === f ? "primary" : "secondary"}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {t(`loans.filters.${f}`)}
          </Button>
        ))}
      </div>
      {isLoading && <ListSkeleton />}
      {isError && <ErrorMessage message={t("common.error")} />}
      {!isLoading && !isError && loans.length === 0 && <EmptyState title={t("loans.empty")} />}
      {loans.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t("loans.pageTitle")}</caption>
            <thead>
              <tr className="border-b border-border-strong">
                <th scope="col" className="p-2">{t("loans.item")}</th>
                <th scope="col" className="p-2">{t("loans.borrower")}</th>
                <th scope="col" className="p-2">{t("loans.loanedAt")}</th>
                <th scope="col" className="p-2">{t("loans.expectedReturn")}</th>
                <th scope="col" className="p-2">{t("loans.status")}</th>
                <th scope="col" className="p-2">{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              <RowList count={loans.length}>
{loans.map((loan, index) => (
                <RowItem as="tr" key={loan.id} index={index} count={loans.length} className={`hoard-row border-b border-border ${loan.isOverdue ? "bg-danger-soft" : ""}`}>
                  <td className="p-2">
                    {loan.collectionId ? (
                      <Link
                        className="text-accent-fg hover:underline"
                        to={`/collections/${loan.collectionId}/items/${loan.collectionItemId}`}
                      >
                        {loan.itemTitle}
                      </Link>
                    ) : (
                      loan.itemTitle
                    )}
                  </td>
                  <td className="p-2">{loan.borrowerName}</td>
                  <td className="p-2">{formatDate(loan.loanedAt, i18n.language)}</td>
                  <td className="p-2">{loan.expectedReturn ? formatDate(loan.expectedReturn, i18n.language) : "—"}</td>
                  <td className="p-2">
                    <StatusBadge loan={loan} />
                  </td>
                  <td className="p-2">
                    {loan.status === "active" && (
                      <Button requiresWrite
                        type="button"
                        variant="secondary"
                        onClick={() => markReturned.mutate(loan.id)}
                        aria-label={t("loans.markReturnedFor", { title: loan.itemTitle })}
                      >
                        {t("loans.markReturned")}
                      </Button>
                    )}
                  </td>
                </RowItem>
              ))}
</RowList>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
