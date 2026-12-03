import { fetchApi, toSnakeCase } from "./api";
import type {
  Audit,
  AuditApplyResult,
  AuditListItem,
  Label,
  LabelRef,
  LocationDetail,
  LocationInput,
  LocationItem,
  LocationNode,
  ResolvedTarget,
} from "../types/location";

export interface AssignableParams {
  q?: string;
  collectionId?: string;
  excludeLocationId?: string;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(toSnakeCase(body)),
});

export const locationsApi = {
  tree: () => fetchApi<LocationNode[]>("/locations"),
  get: (id: string) => fetchApi<LocationDetail>(`/locations/${id}`),
  items: (id: string, includeDescendants: boolean) =>
    fetchApi<LocationItem[]>(
      `/locations/${id}/items?include_descendants=${includeDescendants}`,
    ),
  unassigned: (q: string) =>
    fetchApi<LocationItem[]>(
      `/locations/unassigned/items${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    ),
  assignable: (params: AssignableParams) => {
    const query = new URLSearchParams();
    if (params.q) query.set("q", params.q);
    if (params.collectionId) query.set("collection_id", params.collectionId);
    if (params.excludeLocationId) query.set("exclude_location_id", params.excludeLocationId);
    const qs = query.toString();
    return fetchApi<LocationItem[]>(`/locations/assignable/items${qs ? `?${qs}` : ""}`);
  },
  create: (data: LocationInput) => fetchApi<LocationNode>("/locations", json("POST", data)),
  update: (id: string, data: Partial<LocationInput>) =>
    fetchApi<LocationNode>(`/locations/${id}`, json("PUT", data)),
  remove: (id: string) => fetchApi<void>(`/locations/${id}`, { method: "DELETE" }),
  moveItems: (itemIds: string[], locationId: string | null) =>
    fetchApi<{ moved: number }>("/locations/move-items", json("POST", { itemIds, locationId })),
  resolve: (kind: string, id: string) => fetchApi<ResolvedTarget>(`/resolve/${kind}/${id}`),
  labels: (labels: LabelRef[]) => fetchApi<Label[]>("/qr/labels", json("POST", { labels })),
};

export const auditsApi = {
  list: () => fetchApi<AuditListItem[]>("/audits"),
  get: (id: string) => fetchApi<Audit>(`/audits/${id}`),
  create: (locationId: string, includeDescendants: boolean) =>
    fetchApi<Audit>("/audits", json("POST", { locationId, includeDescendants })),
  mark: (id: string, itemId: string, status: "found" | "missing" | "pending") =>
    fetchApi<Audit>(`/audits/${id}/mark`, json("POST", { itemId, status })),
  scan: (id: string, code: string) => fetchApi<Audit>(`/audits/${id}/scan`, json("POST", { code })),
  close: (id: string) => fetchApi<Audit>(`/audits/${id}/close`, { method: "POST" }),
  apply: (id: string, unassignMissing: boolean) =>
    fetchApi<AuditApplyResult>(`/audits/${id}/apply`, json("POST", { unassignMissing })),
};
