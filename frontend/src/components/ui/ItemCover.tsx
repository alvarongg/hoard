import { useState } from "react";
import { Disc3, Gamepad2, ImageOff, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

const SIZES = {
  sm: "h-16 w-12",
  md: "h-28 w-20",
  lg: "h-56 w-40",
  /** Uniform square frame: landscape and portrait covers waste the same space. */
  square: "h-24 w-24",
  fluid: "aspect-[3/4] w-full",
} as const;

const KIND_ICONS: Record<string, LucideIcon> = {
  videogame: Gamepad2,
  console: Gamepad2,
  music_vinyl: Disc3,
  music_cd: Disc3,
};

interface ItemCoverProps {
  /** Catalog kind: picks the placeholder icon (platform icon when known). */
  kind?: string | null;
  /** Preferred source: the offline (mirrored) copy when there is one. */
  src: string | null | undefined;
  /** Used only when ``src`` fails to load (e.g. the external URL). */
  fallbackSrc?: string | null;
  title: string;
  size?: keyof typeof SIZES;
  className?: string;
  /** Fill the letterbox with a blurred copy of the cover (decorative, hidden from AT). */
  blurredFill?: boolean;
}

/** Cover/photo of a catalog item with a neutral placeholder when missing or broken. */
export function ItemCover({
  src,
  fallbackSrc,
  title,
  size = "md",
  className,
  kind,
  blurredFill = false,
}: ItemCoverProps) {
  const PlaceholderIcon = (kind && KIND_ICONS[kind]) || ImageOff;
  const sources = [src, fallbackSrc].filter(
    (s, i, all): s is string => Boolean(s) && all.indexOf(s) === i,
  );
  const [failedCount, setFailedCount] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const current = sources[failedCount];
  const frame = cn(
    "shrink-0 overflow-hidden rounded border border-border bg-surface-muted",
    SIZES[size],
    className,
  );

  const iconSize = size === "sm" ? 16 : 24;
  if (!current) {
    return (
      <div
        {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
        data-testid="item-cover-placeholder"
        className={cn(frame, "flex items-center justify-center text-content-muted")}
      >
        <PlaceholderIcon size={iconSize} aria-hidden="true" />
      </div>
    );
  }
  return (
    <span className={cn(frame, "relative block")}>
      {loadedSrc !== current && (
        <span
          aria-hidden="true"
          data-testid="item-cover-backdrop"
          className="absolute inset-0 flex items-center justify-center text-content-muted"
        >
          <PlaceholderIcon size={iconSize} aria-hidden="true" />
        </span>
      )}
      {blurredFill && loadedSrc === current && (
        <img
          src={current}
          alt=""
          aria-hidden="true"
          data-testid="item-cover-fill"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-md"
        />
      )}
      <img
        key={current}
        src={current}
        alt={title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedCount((n) => n + 1)}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth === 0) setFailedCount((n) => n + 1);
          else setLoadedSrc(current);
        }}
        className="absolute inset-0 h-full w-full object-contain"
      />
    </span>
  );
}
