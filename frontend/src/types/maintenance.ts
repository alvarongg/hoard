export type MaintenanceState = "pending" | "overdue" | "done" | "all";

export interface MaintenanceEntry {
  id: string;
  collectionItemId: string;
  maintenanceType: string;
  dueDate: string;
  notes?: string | null;
  intervalDays?: number | null;
  isDone: boolean;
  doneDate?: string | null;
  doneNotes?: string | null;
  itemTitle: string;
  collectionId?: string | null;
  isOverdue: boolean;
  daysUntilDue: number;
}

export interface MaintenanceRange {
  state: MaintenanceState;
  start?: string;
  end?: string;
}
