import { toCamelCase } from "../services/api";
import { enqueue } from "./queue";
import type { NewQueuedOperation } from "./types";

export const OPERATION_QUEUED_EVENT = "hoard:operation-queued";

type UpdatedAtResolver = (entityType: string, entityId: string) => string | null;
let resolveUpdatedAt: UpdatedAtResolver | null = null;

/** Register how to read an entity's last known ``updatedAt`` (the query cache). */
export function setUpdatedAtResolver(fn: UpdatedAtResolver | null): void {
  resolveUpdatedAt = fn;
}

type QueueableMethod = NewQueuedOperation["method"];

/** Endpoints that must never be queued (they need the server right now). */
const NON_QUEUEABLE = /^\/(backups|catalog-import|catalog-library|price-lookup)/;

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function parseBody(body: BodyInit | null | undefined): unknown {
  if (typeof body !== "string") return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

export interface OfflineEnqueueResult {
  queued: true;
  /** Best-effort optimistic value for the caller (camelCase left to caller). */
  optimistic: unknown;
}

/**
 * When the browser is offline and the request is a JSON mutation, store it in
 * the queue instead of sending it. Returns null when the request must go to
 * the network as usual.
 */
export async function enqueueIfOffline(
  endpoint: string,
  options: RequestInit,
): Promise<OfflineEnqueueResult | null> {
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "POST" && method !== "PUT" && method !== "DELETE") return null;
  if (!isOffline()) return null;
  if (options.body instanceof FormData) return null;
  if (NON_QUEUEABLE.test(endpoint)) return null;

  const path = endpoint.split("?")[0] ?? endpoint;
  const [entityType = "unknown", entityId = null] = path
    .split("/")
    .filter(Boolean);
  const body = parseBody(options.body);
  const fromBody =
    body && typeof body === "object" && "updated_at" in body
      ? String((body as { updated_at: unknown }).updated_at)
      : null;
  const updatedAt =
    fromBody ?? (method !== "POST" && entityId ? (resolveUpdatedAt?.(entityType, entityId) ?? null) : null);

  await enqueue({
    entityType,
    entityId,
    method: method as QueueableMethod,
    endpoint,
    body,
    entityUpdatedAt: updatedAt,
  });
  window.dispatchEvent(
    new CustomEvent(OPERATION_QUEUED_EVENT, {
      detail: {
        entityType,
        entityId,
        method: method as QueueableMethod,
        body: toCamelCase(body),
      },
    }),
  );
  return { queued: true, optimistic: body };
}
