import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { consumablesApi } from "../services/consumablesApi";
import type {
  Consumable,
  ConsumableCategoryStats,
  ConsumableCreate,
  ConsumableFilters,
  ConsumableInput,
  ConsumableSummary,
  ExpiryEvent,
  MovementInput,
  StockMovement,
} from "../types/consumable";

const KEY = ["consumables"] as const;

/** Stock changes also move the bell alerts and the shortage flags of maintenance tasks. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
    void qc.invalidateQueries({ queryKey: ["maintenance"] });
  };
}

export function useConsumables(filters: ConsumableFilters = {}) {
  const invalidate = useInvalidate();
  const query = useQuery<Consumable[], Error>({
    queryKey: [
      ...KEY,
      "list",
      filters.search ?? "",
      filters.category ?? "",
      !!filters.lowOnly,
      filters.expiry ?? "",
      filters.sort ?? "name",
    ],
    queryFn: () => consumablesApi.list(filters),
  });
  const create = useMutation<Consumable, Error, ConsumableCreate>({
    mutationFn: consumablesApi.create,
    onSuccess: invalidate,
  });
  const update = useMutation<Consumable, Error, { id: string; data: ConsumableInput }>({
    mutationFn: ({ id, data }) => consumablesApi.update(id, data),
    onSuccess: invalidate,
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: consumablesApi.remove,
    onSuccess: invalidate,
  });
  const addMovement = useMutation<StockMovement, Error, { id: string; data: MovementInput }>({
    mutationFn: ({ id, data }) => consumablesApi.addMovement(id, data),
    onSuccess: invalidate,
  });
  const setPhoto = useMutation<Consumable, Error, { id: string; file: File | null }>({
    mutationFn: ({ id, file }) =>
      file ? consumablesApi.uploadPhoto(id, file) : consumablesApi.removePhoto(id),
    onSuccess: invalidate,
  });
  return { ...query, create, update, remove, addMovement, setPhoto };
}

export function useConsumableSummary() {
  return useQuery<ConsumableSummary, Error>({
    queryKey: [...KEY, "summary"],
    queryFn: consumablesApi.summary,
  });
}

export function useConsumableCategoryStats() {
  return useQuery<ConsumableCategoryStats, Error>({
    queryKey: [...KEY, "categories"],
    queryFn: consumablesApi.categories,
  });
}

export function useConsumableMovements(id: string | undefined) {
  return useQuery<StockMovement[], Error>({
    queryKey: [...KEY, "movements", id],
    queryFn: () => consumablesApi.movements(id as string),
    enabled: Boolean(id),
  });
}

/** Expiry dates inside a calendar window (shown next to the maintenance tasks). */
export function useExpiryEvents(start: string | undefined, end: string | undefined) {
  return useQuery<ExpiryEvent[], Error>({
    queryKey: [...KEY, "expiries", start, end],
    queryFn: () => consumablesApi.expiryEvents(start as string, end as string),
    enabled: Boolean(start && end),
  });
}
