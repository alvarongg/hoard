import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "../../lib/utils";

const SIZES = {
  sm: "h-16 w-12",
  md: "h-28 w-20",
  lg: "h-56 w-40",
} as const;

interface ItemCoverProps {
  src: string | null | undefined;
  title: string;
  size?: keyof typeof SIZES;
  className?: string;
}

/** Cover/photo of a catalog item with a neutral placeholder when missing or broken. */
export function ItemCover({ src, title, size = "md", className }: ItemCoverProps) {
  const [failed, setFailed] = useState(false);
  const frame = cn(
    "shrink-0 overflow-hidden rounded border border-border bg-surface-muted",
    SIZES[size],
    className,
  );

  if (!src || failed) {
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
      src={src}
      alt={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn(frame, "object-contain")}
    />
  );
}
