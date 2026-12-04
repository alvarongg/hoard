export type NotificationKind =
  | "loan_overdue"
  | "loan_due_soon"
  | "maintenance_overdue"
  | "maintenance_due_soon"
  | "stock_last_one"
  | "stock_back"
  | "consumable_low"
  | "consumable_out"
  | "consumable_expiring"
  | "consumable_expired";

export type NotificationSeverity = "critical" | "warning" | "info";

export interface NotificationItem {
  key: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  itemTitle: string;
  collectionId?: string | null;
  collectionItemId?: string | null;
  wishlistItemId?: string | null;
  watchId?: string | null;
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
