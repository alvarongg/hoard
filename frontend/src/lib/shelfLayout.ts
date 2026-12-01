import type { ShelfEntry } from "../types/shelf";

export const MIN_TILE_WIDTH = 72;
export const MAX_TILE_WIDTH = 240;
export const DEFAULT_TILE_WIDTH = 120;
export const TILE_GAP = 12;
export const OVERSCAN_ROWS = 3;
export const HEADER_ROW_HEIGHT = 44;
/** Cover tiles are 3:4; the caption below adds a fixed height. */
export const CAPTION_HEIGHT = 40;
export const SPINE_WIDTH = 40;
export const SPINE_HEIGHT = 220;

export type ShelfRow =
  | { kind: "header"; label: string; key: string }
  | { kind: "items"; entries: ShelfEntry[]; key: string };

export function columnsFor(containerWidth: number, tileWidth: number): number {
  if (containerWidth <= 0) return 1;
  return Math.max(1, Math.floor((containerWidth + TILE_GAP) / (tileWidth + TILE_GAP)));
}

/** Chunk entries into rows of ``columns``, starting a new row at each group change. */
export function buildRows(entries: ShelfEntry[], columns: number, grouped: boolean): ShelfRow[] {
  const rows: ShelfRow[] = [];
  let current: ShelfEntry[] = [];
  let currentGroup: string | null | undefined;
  const flush = () => {
    if (current.length === 0) return;
    rows.push({ kind: "items", entries: current, key: `r-${current[0]?.id ?? rows.length}` });
    current = [];
  };
  for (const entry of entries) {
    if (grouped && entry.group !== currentGroup) {
      flush();
      currentGroup = entry.group;
      rows.push({ kind: "header", label: entry.group ?? "", key: `h-${rows.length}` });
    }
    current.push(entry);
    if (current.length === columns) flush();
  }
  flush();
  return rows;
}

export function rowHeight(row: ShelfRow, tileHeight: number): number {
  return row.kind === "header" ? HEADER_ROW_HEIGHT : tileHeight + TILE_GAP;
}

export interface VisibleWindow {
  start: number;
  end: number;
  offsets: number[];
  totalHeight: number;
}

/** Rows to render for a scroll position (prefix sums + binary search; O(log n) per frame). */
export function visibleWindow(
  rows: ShelfRow[],
  tileHeight: number,
  scrollTop: number,
  viewportHeight: number,
): VisibleWindow {
  const offsets: number[] = new Array(rows.length + 1);
  offsets[0] = 0;
  rows.forEach((row, i) => {
    offsets[i + 1] = (offsets[i] ?? 0) + rowHeight(row, tileHeight);
  });
  const totalHeight = offsets[rows.length] ?? 0;
  const first = lowerBound(offsets, scrollTop);
  const last = lowerBound(offsets, scrollTop + viewportHeight);
  return {
    start: Math.max(0, first - OVERSCAN_ROWS),
    end: Math.min(rows.length, last + 1 + OVERSCAN_ROWS),
    offsets,
    totalHeight,
  };
}

/** Index of the row containing ``y`` (largest i with offsets[i] <= y). */
function lowerBound(offsets: number[], y: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((offsets[mid] ?? 0) <= y) lo = mid;
    else hi = mid - 1;
  }
  return Math.min(lo, Math.max(0, offsets.length - 2));
}
