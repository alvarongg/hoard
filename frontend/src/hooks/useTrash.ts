import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { trashApi } from "../services/trashApi";
import type { TrashCount, TrashEntityType, TrashEntry, TrashSettings } from "../types/trash";

const TRASH_KEY = ["trash"] as const;

export function useTrash(entityType?: TrashEntityType) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: TRASH_KEY });
    void qc.invalidateQueries({ queryKey: ["audit"] });
  };
  // A restored item reappears in every list, so refetch everything else too.
  const refreshAll = () => {
    void qc.invalidateQueries();
  };

  const query = useQuery<TrashEntry[], Error>({
    queryKey: [...TRASH_KEY, entityType ?? "all"],
    queryFn: () => trashApi.list(entityType),
  });
  const restore = useMutation<TrashEntry, Error, TrashEntry>({
    mutationFn: (e) => trashApi.restore(e.entityType, e.entityId),
    onSuccess: refreshAll,
  });
  const purge = useMutation<void, Error, TrashEntry>({
    mutationFn: (e) => trashApi.purge(e.entityType, e.entityId),
    onSuccess: refresh,
  });
  const empty = useMutation<TrashCount, Error, void>({
    mutationFn: () => trashApi.empty(),
    onSuccess: refresh,
  });
  return { ...query, restore, purge, empty };
}

export function useTrashSettings() {
  const qc = useQueryClient();
  const query = useQuery<TrashSettings, Error>({
    queryKey: [...TRASH_KEY, "settings"],
    queryFn: () => trashApi.getSettings(),
  });
  const update = useMutation<TrashSettings, Error, TrashSettings>({
    mutationFn: (data) => trashApi.updateSettings(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...TRASH_KEY, "settings"] }),
  });
  return { ...query, update };
}
