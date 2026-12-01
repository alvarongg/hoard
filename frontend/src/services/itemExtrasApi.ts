import { API_BASE_URL, fetchApi } from "./api";
import type { AttachmentKind, ItemAttachment, ItemRelation, RelationType } from "../types/itemExtras";

/** URL of an attachment file; the session cookie authenticates the request. */
export function attachmentUrl(id: string, inline = false): string {
  return `${API_BASE_URL}/attachments/${id}/download${inline ? "?inline=true" : ""}`;
}

export const attachmentsApi = {
  list: (itemId: string): Promise<ItemAttachment[]> =>
    fetchApi<ItemAttachment[]>(`/items/${itemId}/attachments`),

  upload: (
    itemId: string,
    file: File,
    kind: AttachmentKind,
    title?: string,
  ): Promise<ItemAttachment> => {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    if (title) form.append("title", title);
    return fetchApi<ItemAttachment>(`/items/${itemId}/attachments`, { method: "POST", body: form });
  },

  delete: (id: string): Promise<void> => fetchApi<void>(`/attachments/${id}`, { method: "DELETE" }),
};

export const relationsApi = {
  list: (itemId: string): Promise<ItemRelation[]> =>
    fetchApi<ItemRelation[]>(`/items/${itemId}/relations`),

  create: (itemId: string, relatedItemId: string, relationType: RelationType): Promise<ItemRelation> =>
    fetchApi<ItemRelation>(`/items/${itemId}/relations`, {
      method: "POST",
      body: JSON.stringify({ related_item_id: relatedItemId, relation_type: relationType }),
    }),

  delete: (id: string): Promise<void> => fetchApi<void>(`/item-relations/${id}`, { method: "DELETE" }),
};
