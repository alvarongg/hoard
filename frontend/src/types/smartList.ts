export interface SmartListFilter {
  q: string | null;
  collectionIds: string[];
  kinds: string[];
  platforms: string[];
  regions: string[];
  countries: string[];
  yearMin: number | null;
  yearMax: number | null;
  conditions: string[];
  parts: string[];
  authenticity: string[];
  toComplete: boolean | null;
  toImprove: boolean | null;
  sources: string[];
  paidMin: number | null;
  paidMax: number | null;
  valueMin: number | null;
  valueMax: number | null;
  acquiredFrom: string | null;
  acquiredTo: string | null;
  hasPhotos: boolean | null;
  hasPrice: boolean | null;
  tags: string[];
  sort: string;
}

export interface SmartList {
  id: string;
  name: string;
  description: string | null;
  definition: SmartListFilter;
  createdAt: string;
}

export interface SmartListCreate {
  name: string;
  description?: string | null;
  definition: SmartListFilter;
}

export interface TagCount {
  tag: string;
  count: number;
}
