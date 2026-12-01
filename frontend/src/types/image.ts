export interface ItemImage {
  id: string;
  collectionItemId: string;
  filePath: string;
  fileName: string;
  fileSize: number | null;
  mimeType: string | null;
  imageType: string | null;
  description: string | null;
  /** Part of the item shown (template key); null = general. */
  componentKey?: string | null;
  sortOrder?: number;
  isPrimary: boolean;
  uploadedAt: string;
}
