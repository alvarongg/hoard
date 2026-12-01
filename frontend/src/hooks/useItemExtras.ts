import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { attachmentsApi, relationsApi } from "../services/itemExtrasApi";
import type { AttachmentKind, ItemAttachment, ItemRelation, RelationType } from "../types/itemExtras";

export function useAttachments(itemId: string) {
  const qc = useQueryClient();
  const key = ["items", itemId, "attachments"] as const;
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const query = useQuery<ItemAttachment[], Error>({
    queryKey: key,
    queryFn: () => attachmentsApi.list(itemId),
    enabled: !!itemId,
  });
  const upload = useMutation<ItemAttachment, Error, { file: File; kind: AttachmentKind; title?: string }>({
    mutationFn: ({ file, kind, title }) => attachmentsApi.upload(itemId, file, kind, title),
    onSuccess: refresh,
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: (id) => attachmentsApi.delete(id),
    onSuccess: refresh,
  });
  return { ...query, upload, remove };
}

export function useRelations(itemId: string) {
  const qc = useQueryClient();
  const key = ["items", itemId, "relations"] as const;
  // A relation shows on both items: refresh every cached relation list.
  const refresh = () =>
    qc.invalidateQueries({ queryKey: ["items"], predicate: (q) => q.queryKey[2] === "relations" });

  const query = useQuery<ItemRelation[], Error>({
    queryKey: key,
    queryFn: () => relationsApi.list(itemId),
    enabled: !!itemId,
  });
  const create = useMutation<ItemRelation, Error, { relatedItemId: string; relationType: RelationType }>({
    mutationFn: ({ relatedItemId, relationType }) => relationsApi.create(itemId, relatedItemId, relationType),
    onSuccess: refresh,
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: (id) => relationsApi.delete(id),
    onSuccess: refresh,
  });
  return { ...query, create, remove };
}
