import { useState, type FormEvent } from "react";
import { RowItem, RowList } from "../motion";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { formatDate } from "../../lib/format";
import { useItemLoans } from "../../hooks/useLoans";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

interface LoanPanelProps {
  collectionItemId: string;
}

/** Lend an owned copy, mark it returned and see who had it before. */
export function LoanPanel({ collectionItemId }: LoanPanelProps) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const { data: loans = [], lend, markReturned } = useItemLoans(collectionItemId);
  const [borrower, setBorrower] = useState("");
  const [contact, setContact] = useState("");
  const [expected, setExpected] = useState("");
  const active = loans.find((loan) => loan.status === "active");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    lend.mutate(
      {
        borrowerName: borrower.trim(),
        borrowerContact: contact.trim() || null,
        expectedReturn: expected || null,
      },
      {
        onSuccess: () => {
          setBorrower("");
          setContact("");
          setExpected("");
        },
      },
    );
  };

  return (
    <section aria-labelledby="item-loans" className="mt-6 rounded-lg border border-border p-4">
      <h2 id="item-loans" className="mb-3 text-lg font-semibold">
        {t("loans.title")}
      </h2>
      {active ? (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p className="text-sm">
            {t("loans.lentTo", { name: active.borrowerName })}
            {active.expectedReturn ? ` · ${t("loans.expectedOn", { date: active.expectedReturn })}` : ""}
          </p>
          {active.isOverdue && (
            <Badge tone="danger" label={t("loans.overdueDays", { count: active.daysOverdue })} icon="⚠" />
          )}
          <Button requiresWrite
            type="button"
            variant="secondary"
            isLoading={markReturned.isPending}
            onClick={() => markReturned.mutate(active.id)}
          >
            {t("loans.markReturned")}
          </Button>
        </div>
      ) : canWrite ? (
        <form onSubmit={submit} className="mb-4 grid gap-3 md:grid-cols-4 md:items-end">
          <Input label={t("loans.borrower")} value={borrower} onChange={(e) => setBorrower(e.target.value)} required />
          <Input label={t("loans.contact")} value={contact} onChange={(e) => setContact(e.target.value)} />
          <Input
            label={t("loans.expectedReturn")}
            type="date"
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
          />
          <Button requiresWrite type="submit" isLoading={lend.isPending} disabled={!borrower.trim()}>
            {t("loans.lend")}
          </Button>
        </form>
      ) : null}
      {lend.isError && (
        <p role="alert" className="mb-2 text-sm text-danger-fg">
          {t("loans.lendError")}
        </p>
      )}
      <h3 className="mb-1 text-sm font-semibold">{t("loans.history")}</h3>
      {loans.length === 0 ? (
        <p className="text-sm text-content-muted">{t("loans.historyEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          <RowList count={loans.length}>
{loans.map((loan, index) => (
            <RowItem key={loan.id} index={index} count={loans.length}>
              {loan.borrowerName} · {formatDate(loan.loanedAt)} → {loan.returnedAt ? formatDate(loan.returnedAt) : t("loans.stillOut")}
            </RowItem>
          ))}
</RowList>
        </ul>
      )}
    </section>
  );
}
