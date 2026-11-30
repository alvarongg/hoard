import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "../../lib/utils";

const SIZES = {
  sm: "h-16 w-12",
  md: "h-28 w-20",
  lg: "h-56 w-40",
  fluid: "aspect-[3/4] w-full",
} as const;

interface ItemCoverProps {
  /** Preferred source: the offline (mirrored) copy when there is one. */
  src: string | null | undefined;
  /** Used only when ``src`` fails to load (e.g. the external URL). */
  fallbackSrc?: string | null;
  title: string;
  size?: keyof typeof SIZES;
  className?: string;
}

/** Cover/photo of a catalog item with a neutral placeholder when missing or broken. */
export function ItemCover({
  src,
  fallbackSrc,
  title,
  size = "md",
  className,
}: ItemCoverProps) {
  const sources = [src, fallbackSrc].filter(
    (s, i, all): s is string => Boolean(s) && all.indexOf(s) === i,
  );
  const [failedCount, setFailedCount] = useState(0);
  const current = sources[failedCount];
  const frame = cn(
    "shrink-0 overflow-hidden rounded border border-border bg-surface-muted",
    SIZES[size],
    className,
  );

  if (!current) {
    return (
      <div
        {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
        data-testid="item-cover-placeholder"
        className={cn(frame, "flex items-center justify-center text-content-muted")}
      >
        <ImageOff size={size === "sm" ? 16 : 24} aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      key={current}
      src={current}
      alt={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedCount((n) => n + 1)}
      className={cn(frame, "object-contain")}
    />
  );
}
