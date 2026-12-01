import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CAPTION_HEIGHT,
  SPINE_HEIGHT,
  SPINE_WIDTH,
  TILE_GAP,
  buildRows,
  columnsFor,
  visibleWindow,
} from "../../lib/shelfLayout";
import { ShelfTile } from "./ShelfTile";
import type { ShelfEntry } from "../../types/shelf";

const FETCH_AHEAD_PX = 1200;

interface VirtualShelfProps {
  entries: ShelfEntry[];
  collectionId: string;
  grouped: boolean;
  mode: "covers" | "spines";
  tileWidth: number;
  hasMore: boolean;
  onNeedMore: () => void;
  groupCounts: Record<string, number>;
}

/** Windowed grid: only the rows near the viewport are in the DOM (works for thousands). */
export function VirtualShelf({
  entries,
  collectionId,
  grouped,
  mode,
  tileWidth,
  hasMore,
  onNeedMore,
  groupCounts,
}: VirtualShelfProps) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 600 });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const itemWidth = mode === "spines" ? SPINE_WIDTH : tileWidth;
  const tileHeight =
    mode === "spines" ? SPINE_HEIGHT : Math.round((tileWidth * 4) / 3) + CAPTION_HEIGHT;
  const columns = columnsFor(size.width, itemWidth);
  const rows = useMemo(() => buildRows(entries, columns, grouped), [entries, columns, grouped]);
  const win = useMemo(
    () => visibleWindow(rows, tileHeight, scrollTop, size.height),
    [rows, tileHeight, scrollTop, size.height],
  );

  useEffect(() => {
    if (hasMore && win.totalHeight - scrollTop - size.height < FETCH_AHEAD_PX) onNeedMore();
  }, [hasMore, win.totalHeight, scrollTop, size.height, onNeedMore]);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={t("shelf.region")}
      tabIndex={0}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="h-[70vh] overflow-y-auto rounded-lg border border-border bg-surface p-3"
    >
      <div style={{ height: win.totalHeight, position: "relative" }}>
        {rows.slice(win.start, win.end).map((row, i) => {
          const index = win.start + i;
          const style = { position: "absolute" as const, top: win.offsets[index], left: 0, right: 0 };
          if (row.kind === "header") {
            return (
              <h2 key={row.key} style={style} className="flex items-end gap-2 pb-1 text-lg font-semibold text-content">
                {row.label || t("shelf.unassigned")}
                <span className="text-sm font-normal text-content-muted">
                  {groupCounts[row.label] ?? ""}
                </span>
              </h2>
            );
          }
          return (
            <ul key={row.key} style={{ ...style, gap: TILE_GAP }} className="flex">
              {row.entries.map((entry) => (
                <li key={entry.id}>
                  <ShelfTile
                    entry={entry}
                    collectionId={collectionId}
                    mode={mode}
                    width={itemWidth}
                  />
                </li>
              ))}
            </ul>
          );
        })}
      </div>
    </div>
  );
}
