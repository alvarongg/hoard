import type { ItemCondition, PartsSummary } from "./item";

/** A copy of a catalog item found by the duplicate check. */
export interface DuplicateCopy {
  id: string;
  collectionId: string;
  collectionIds: string[];
  collectionNames: string[];
  condition: ItemCondition;
  isComplete: boolean;
  partsSummary: PartsSummary | null;
}

export interface DuplicateCheck {
  catalogItemId: string;
  inCollection: DuplicateCopy[];
  elsewhere: DuplicateCopy[];
  hasDuplicates: boolean;
}

export interface CopyPartState {
  key: string;
  isPresent: boolean;
  condition: ItemCondition | null;
  conditionNotes: string | null;
}

export interface CopyColumn {
  id: string;
  index: number;
  condition: ItemCondition;
  isComplete: boolean;
  partsSummary: PartsSummary | null;
  parts: CopyPartState[];
}

export interface CopyPartTemplate {
  key: string;
  nameEs: string;
  nameEn: string | null;
  role: string;
}

export interface CopiesComparison {
  catalogItemId: string;
  collectionId: string;
  count: number;
  parts: CopyPartTemplate[];
  copies: CopyColumn[];
  /** ``condition`` and/or part keys whose state differs between copies. */
  differences: string[];
}
