import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loansApi } from "../services/loansApi";
import type { LoanCreate, LoanFilter } from "../types/loan";

function useInvalidateLoans(collectionItemId?: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["loans"] });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    if (collectionItemId) void qc.invalidateQueries({ queryKey: ["loan-history", collectionItemId] });
  };
}

/** "Lent out now" / overdue / returned listing across all items. */
export function useLoans(status: LoanFilter) {
  const refresh = useInvalidateLoans();
  const query = useQuery({ queryKey: ["loans", status], queryFn: () => loansApi.list(status) });
  const markReturned = useMutation({
    mutationFn: (loanId: string) => loansApi.markReturned(loanId),
    onSuccess: refresh,
  });
  return { ...query, markReturned };
}

/** Loan history of one collection item plus lend / return actions. */
export function useItemLoans(collectionItemId: string) {
  const refresh = useInvalidateLoans(collectionItemId);
  const query = useQuery({
    queryKey: ["loan-history", collectionItemId],
    queryFn: () => loansApi.history(collectionItemId),
    enabled: Boolean(collectionItemId),
  });
  const lend = useMutation({
    mutationFn: (data: LoanCreate) => loansApi.lend(collectionItemId, data),
    onSuccess: refresh,
  });
  const markReturned = useMutation({
    mutationFn: (loanId: string) => loansApi.markReturned(loanId),
    onSuccess: refresh,
  });
  return { ...query, lend, markReturned };
}
