import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { locationsApi, type AssignableParams } from "../services/locationsApi";
import type {
  LocationDetail,
  LocationInput,
  LocationItem,
  LocationNode,
} from "../types/location";

const KEY = ["locations"] as const;

export function useLocationTree() {
  return useQuery<LocationNode[], Error>({ queryKey: KEY, queryFn: locationsApi.tree });
}

export function useLocationDetail(id: string | undefined) {
  return useQuery<LocationDetail, Error>({
    queryKey: [...KEY, "detail", id],
    queryFn: () => locationsApi.get(id as string),
    enabled: Boolean(id),
  });
}

export function useLocationItems(id: string | undefined, includeDescendants: boolean) {
  return useQuery<LocationItem[], Error>({
    queryKey: [...KEY, "items", id, includeDescendants],
    queryFn: () => locationsApi.items(id as string, includeDescendants),
    enabled: Boolean(id),
  });
}

export function useUnassignedItems(q: string, enabled: boolean) {
  return useQuery<LocationItem[], Error>({
    queryKey: [...KEY, "unassigned", q],
    queryFn: () => locationsApi.unassigned(q),
    enabled,
  });
}

export function useAssignableItems(params: AssignableParams, enabled: boolean) {
  return useQuery<LocationItem[], Error>({
    queryKey: [...KEY, "assignable", params],
    queryFn: () => locationsApi.assignable(params),
    enabled,
  });
}

export function useLocationMutations() {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: KEY });
    queryClient.invalidateQueries({ queryKey: ["shelf"] });
  };

  const create = useMutation<LocationNode, Error, LocationInput>({
    mutationFn: locationsApi.create,
    onSuccess: refresh,
  });
  const update = useMutation<
    LocationNode,
    Error,
    { id: string; data: Partial<LocationInput> }
  >({
    mutationFn: ({ id, data }) => locationsApi.update(id, data),
    onSuccess: refresh,
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: locationsApi.remove,
    onSuccess: refresh,
  });
  const moveItems = useMutation<
    { moved: number },
    Error,
    { itemIds: string[]; locationId: string | null }
  >({
    mutationFn: ({ itemIds, locationId }) => locationsApi.moveItems(itemIds, locationId),
    onSuccess: () => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });

  return { create, update, remove, moveItems };
}
