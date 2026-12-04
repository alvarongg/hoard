import type { AutoAssigned } from "../types/autoAssign";

type Listener = () => void;

const listeners = new Set<Listener>();
let current: AutoAssigned[] = [];

/** Subscribe to notice changes (useSyncExternalStore contract). */
export function subscribeAutoAssign(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAutoAssignSnapshot(): AutoAssigned[] {
  return current;
}

function emit(next: AutoAssigned[]): void {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Whether the value is an API entry describing something that was auto-assigned. */
function isEntry(value: unknown): value is AutoAssigned {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<AutoAssigned>;
  return typeof entry.collectionId === "string" && Array.isArray(entry.catalogIds);
}

/** Show the notice when an API response reports automatic assignments. */
export function notifyAutoAssigned(response: unknown): void {
  if (typeof response !== "object" || response === null) return;
  const entries = (response as { autoAssigned?: unknown }).autoAssigned;
  if (!Array.isArray(entries)) return;
  const found = entries.filter(isEntry);
  if (found.length > 0) emit(found);
}

export function dismissAutoAssigned(): void {
  if (current.length > 0) emit([]);
}
