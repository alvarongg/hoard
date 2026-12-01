export type ReportCurrency = "USD" | "ARS";

export interface PnlTotals {
  itemCount: number;
  cost: string;
  costBasis: string;
  proceeds: string;
  currentValue: string;
  realizedPnl: string;
  unrealizedPnl: string;
  totalPnl: string;
  roiPercentage: string | null;
  realizedRoiPercentage: string | null;
  unrealizedRoiPercentage: string | null;
}

export interface GroupPnl extends PnlTotals {
  groupId: string | null;
  groupName: string;
}

export interface ItemPnl {
  itemId: string;
  title: string;
  collectionId: string;
  collectionName: string;
  subCategoryId: string | null;
  subCategoryName: string | null;
  status: "sold" | "held";
  cost: string;
  proceeds: string;
  currentValue: string | null;
  realizedPnl: string | null;
  unrealizedPnl: string | null;
  roiPercentage: string | null;
  incomplete: boolean;
}

export interface RoiReport {
  currency: ReportCurrency;
  total: PnlTotals;
  byCollection: GroupPnl[];
  byCategory: GroupPnl[];
  items: ItemPnl[];
  incompleteItems: number;
}
