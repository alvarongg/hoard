export type WarrantyState = "none" | "active" | "expiringSoon" | "expired";

/** Days ahead of the expiry from which the dashboard flags a warranty (mirrors the backend). */
export const WARRANTY_ALERT_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export interface WarrantyStatus {
  state: WarrantyState;
  /** Whole days until expiry (negative once expired); null without a date. */
  daysLeft: number | null;
}

function startOfDayUtc(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Status of a warranty given its ISO expiry date (YYYY-MM-DD). */
export function warrantyStatus(
  expiresOn: string | null | undefined,
  today: Date = new Date(),
): WarrantyStatus {
  if (!expiresOn) return { state: "none", daysLeft: null };
  const [y, m, d] = expiresOn.split("-").map(Number);
  if (!y || !m || !d) return { state: "none", daysLeft: null };
  const daysLeft = Math.round((Date.UTC(y, m - 1, d) - startOfDayUtc(today)) / MS_PER_DAY);
  if (daysLeft < 0) return { state: "expired", daysLeft };
  return { state: daysLeft <= WARRANTY_ALERT_DAYS ? "expiringSoon" : "active", daysLeft };
}

/** Human-readable size: 1.2 MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
