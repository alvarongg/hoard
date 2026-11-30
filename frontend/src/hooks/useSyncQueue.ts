import { useCallback, useEffect, useRef, useState } from "react";
import {
  counts as queueCounts,
  listByStatus,
  remove,
  requeue,
  subscribeQueue,
} from "../offline/queue";
import { drainQueue } from "../offline/sync";
import type { QueuedOperation, QueuedStatus } from "../offline/types";
import { useOnlineStatus } from "./useOnlineStatus";

const EMPTY_COUNTS: Record<QueuedStatus, number> = {
  pending: 0,
  applied: 0,
  conflict: 0,
  failed: 0,
};

export interface SyncQueueState {
  counts: Record<QueuedStatus, number>;
  conflicts: QueuedOperation[];
  failed: QueuedOperation[];
  isSyncing: boolean;
  /** Re-queue a failed operation and try to drain again. */
  retry: (id: number) => Promise<void>;
  /**
   * Resolve a conflict. keep=true re-applies the local change (it is sent
   * even though the server copy is newer); keep=false discards it.
   */
  resolveConflict: (id: number, keep: boolean) => Promise<void>;
  /** Discard an operation without sending it. */
  discard: (id: number) => Promise<void>;
}

/** Expose the offline queue state and drain it when the connection returns. */
export function useSyncQueue(): SyncQueueState {
  const online = useOnlineStatus();
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [conflicts, setConflicts] = useState<QueuedOperation[]>([]);
  const [failed, setFailed] = useState<QueuedOperation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const [c, conf, fail] = await Promise.all([
        queueCounts(),
        listByStatus("conflict"),
        listByStatus("failed"),
      ]);
      if (!mounted.current) return;
      setCounts(c);
      setConflicts(conf);
      setFailed(fail);
    } catch {
      // IndexedDB unavailable (e.g. private mode): behave as an empty queue.
    }
  }, []);

  const drain = useCallback(async () => {
    setIsSyncing(true);
    try {
      await drainQueue();
    } catch {
      // IndexedDB unavailable: nothing to drain.
    } finally {
      if (mounted.current) setIsSyncing(false);
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const unsubscribe = subscribeQueue(() => {
      void refresh();
    });
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, [refresh]);

  // Drain on mount (if online) and every time the connection is recovered.
  useEffect(() => {
    if (online) void drain();
  }, [online, drain]);

  const retry = useCallback(
    async (id: number) => {
      await requeue(id);
      if (online) await drain();
    },
    [online, drain],
  );

  const resolveConflict = useCallback(
    async (id: number, keep: boolean) => {
      if (keep) {
        // Clear the captured updatedAt so the conflict check does not trip again.
        await requeue(id, { entityUpdatedAt: null });
        if (online) await drain();
      } else {
        await remove(id);
      }
    },
    [online, drain],
  );

  const discard = useCallback(async (id: number) => {
    await remove(id);
  }, []);

  return { counts, conflicts, failed, isSyncing, retry, resolveConflict, discard };
}
