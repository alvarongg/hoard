import { Link } from "react-router-dom";
import { uploadUrl } from "../../services/imagesApi";
import { ItemCover } from "../ui/ItemCover";
import { SPINE_HEIGHT, SPINE_WIDTH } from "../../lib/shelfLayout";
import type { ShelfEntry } from "../../types/shelf";

interface ShelfTileProps {
  entry: ShelfEntry;
  collectionId: string;
  mode: "covers" | "spines";
  width: number;
}

/** A cover (lazy image) or a vertical spine for one owned copy. */
export function ShelfTile({ entry, collectionId, mode, width }: ShelfTileProps) {
  const to = `/collections/${collectionId}/items/${entry.id}`;
  if (mode === "spines") {
    return (
      <Link
        to={to}
        title={entry.title}
        aria-label={entry.title}
        style={{ width: SPINE_WIDTH, height: SPINE_HEIGHT }}
        className="flex items-center justify-center overflow-hidden rounded border border-border bg-surface-muted px-1 hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="max-h-full truncate text-xs font-semibold text-content [writing-mode:vertical-rl]">
          {entry.title}
        </span>
      </Link>
    );
  }
  const src = entry.photoPath ? uploadUrl(entry.photoPath) : entry.coverUrl;
  return (
    <Link
      to={to}
      style={{ width }}
      className="group flex flex-col gap-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <ItemCover
        src={src}
        fallbackSrc={entry.photoPath ? entry.coverUrl : entry.coverFallbackUrl}
        title={entry.title} size="fluid" className="transition-transform group-hover:scale-[1.03] motion-reduce:transition-none" />
      <span aria-hidden="true" className="line-clamp-2 text-xs font-medium text-content">{entry.title}</span>
    </Link>
  );
}
