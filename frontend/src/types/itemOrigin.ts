/** Where a wished / owned item comes from (derived from its catalog item). */
export interface ItemOrigin {
  category: string | null;
  subCategory: string | null;
  catalogId: string | null;
  catalogName: string | null;
  platform: string | null;
  region: string | null;
  language: string | null;
  year: number | null;
}
