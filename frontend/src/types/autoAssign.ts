export interface NamedRef {
  id: string;
  name: string;
}

/** Catalogs / sub-categories linked to a collection so an item could enter it. */
export interface AutoAssigned {
  collectionId: string;
  collectionName: string;
  catalogIds: string[];
  subCategoryIds: string[];
  catalogs: NamedRef[];
  subCategories: NamedRef[];
}
