import type { QueryClient } from "@tanstack/react-query";

export interface QueuedDetail {
  entityType: string;
  entityId: string | null;
  method: "POST" | "PUT" | "DELETE";
  /** camelCase copy of the submitted body. */
  body: unknown;
}

export const normalizeKey = (value: unknown): string =>
  String(value).toLowerCase().replace(/[^a-z0-9]/g, "");

function matches(queryKey: readonly unknown[], entityType: string): boolean {
  const head = normalizeKey(queryKey[0]);
  const target = normalizeKey(entityType);
  return head.length > 0 && (head.includes(target) || target.includes(head));
}

type Row = Record<string, unknown> & { id?: unknown };

/**
 * Apply an offline mutation to the cached list/detail queries of its entity
 * type so the UI reflects it immediately. The real server state replaces this
 * once the queue is drained and the queries are invalidated.
 */
export function applyOptimisticUpdate(
  client: QueryClient,
  detail: QueuedDetail,
): void {
  const { entityType, entityId, method, body } = detail;
  const patch = (body && typeof body === "object" ? body : {}) as Row;

  client.setQueriesData(
    { predicate: (q) => matches(q.queryKey, entityType) },
    (old: unknown) => {
      if (Array.isArray(old)) {
        const rows = old as Row[];
        if (method === "POST") {
          return [...rows, { ...patch, id: `offline-${Date.now()}` }];
        }
        if (method === "PUT" && entityId) {
          return rows.map((r) =>
            String(r.id) === entityId ? { ...r, ...patch } : r,
          );
        }
        if (method === "DELETE" && entityId) {
          return rows.filter((r) => String(r.id) !== entityId);
        }
        return old;
      }
      if (
        method === "PUT" &&
        entityId &&
        old &&
        typeof old === "object" &&
        String((old as Row).id) === entityId
      ) {
        return { ...(old as Row), ...patch };
      }
      return old;
    },
  );
}

/**
 * ``updatedAt`` of an entity as last seen in the query cache. Captured when an
 * edit is queued offline so the sync can detect that someone else changed it.
 */
export function findUpdatedAt(
  client: QueryClient,
  entityType: string,
  entityId: string,
): string | null {
  for (const [key, data] of client.getQueriesData<unknown>({
    predicate: (q) => matches(q.queryKey, entityType),
  })) {
    void key;
    const rows = Array.isArray(data) ? (data as Row[]) : data ? [data as Row] : [];
    const hit = rows.find((r) => r && String(r.id) === entityId);
    const value = hit?.updatedAt;
    if (typeof value === "string") return value;
  }
  return null;
}
