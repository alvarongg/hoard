import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { smartListsApi } from "../services/smartListsApi";
import type { SmartList, SmartListCreate, TagCount } from "../types/smartList";

const KEY = ["smart-lists"] as const;

export function useSmartLists() {
  const qc = useQueryClient();
  const query = useQuery<SmartList[], Error>({ queryKey: KEY, queryFn: () => smartListsApi.list() });
  const create = useMutation<SmartList, Error, SmartListCreate>({
    mutationFn: (data) => smartListsApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: (id) => smartListsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  return { ...query, create, remove };
}

export function useTags() {
  return useQuery<TagCount[], Error>({ queryKey: ["tags"], queryFn: () => smartListsApi.tags() });
}
