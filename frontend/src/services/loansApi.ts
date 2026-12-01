import { fetchApi, toSnakeCase } from "./api";
import type { Loan, LoanCreate, LoanEntry, LoanFilter } from "../types/loan";

export const loansApi = {
  list: (status: LoanFilter = "active"): Promise<LoanEntry[]> =>
    fetchApi<LoanEntry[]>(`/loans?status=${status}`),

  history: (collectionItemId: string): Promise<Loan[]> =>
    fetchApi<Loan[]>(`/collection-items/${collectionItemId}/loans`),

  lend: (collectionItemId: string, data: LoanCreate): Promise<Loan> =>
    fetchApi<Loan>(`/collection-items/${collectionItemId}/loans`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  markReturned: (loanId: string): Promise<Loan> =>
    fetchApi<Loan>(`/loans/${loanId}/return`, { method: "POST", body: JSON.stringify({}) }),
};
