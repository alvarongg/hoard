export type NotificationKind =
  | "loan_overdue"
  | "loan_due_soon"
  | "maintenance_overdue"
  | "maintenance_due_soon";

export type NotificationSeverity = "critical" | "warning" | "info";

export interface NotificationItem {
  key: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  itemTitle: string;
  collectionId?: string | null;
  collectionItemId: string;
  relatedId: string;
  dueDate?: string | null;
  days: number;
  detail?: string | null;
}

export interface NotificationSummary {
  items: NotificationItem[];
  count: number;
  criticalCount: number;
}
