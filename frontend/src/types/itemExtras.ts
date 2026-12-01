export const ATTACHMENT_KINDS = ["invoice", "manual", "certificate", "other"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

/** Accepted document types (must match the backend whitelist). */
export const ATTACHMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export interface ItemAttachment {
  id: string;
  collectionItemId: string;
  kind: AttachmentKind;
  fileName: string;
  fileSize: number;
  mimeType: string;
  title: string | null;
  uploadedAt: string;
}

export const RELATION_TYPES = ["manual", "box", "dlc", "console", "accessory", "related"] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

export interface RelatedItemSummary {
  id: string;
  title: string;
  collectionId: string;
  condition: string;
  catalogName: string | null;
  primaryImagePath: string | null;
}

export interface ItemRelation {
  id: string;
  relationType: RelationType;
  /** outgoing: the other item is this item's `relationType`; incoming: the reverse. */
  direction: "outgoing" | "incoming";
  item: RelatedItemSummary;
  createdAt: string;
}
