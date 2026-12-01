export type LoanStatus = "active" | "returned";
export type LoanFilter = "active" | "overdue" | "returned" | "all";

export interface Loan {
  id: string;
  collectionItemId: string;
  borrowerName: string;
  borrowerContact?: string | null;
  loanedAt: string;
  expectedReturn?: string | null;
  returnedAt?: string | null;
  status: LoanStatus;
  notes?: string | null;
  isOverdue: boolean;
  daysOverdue: number;
  createdAt: string;
  updatedAt: string;
}

export interface LoanEntry extends Loan {
  itemTitle: string;
  collectionId?: string | null;
}

export interface LoanCreate {
  borrowerName: string;
  borrowerContact?: string | null;
  loanedAt?: string | null;
  expectedReturn?: string | null;
  notes?: string | null;
}
