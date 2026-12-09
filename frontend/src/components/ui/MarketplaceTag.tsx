import { ExternalLink } from "lucide-react";
import { detectMarketplace, type MarketplaceId } from "../../lib/marketplace";
import { cn } from "../../lib/utils";

const GLYPH: Partial<Record<MarketplaceId, string>> = {
  ebay: "e",
  amazon: "a",
  mercadolibre: "ML",
  zenmarket: "Z",
  marketplace: "M",
};

/** Small coloured tag with the shop's mark and name, derived from the URL. */
export function MarketplaceTag({ url, className }: { url: string; className?: string }) {
  const info = detectMarketplace(url);
  const glyph = GLYPH[info.id];
  return (
    <span
      data-marketplace={info.id}
      className={cn(
        "inline-flex max-w-[16rem] items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold leading-none",
        className,
      )}
      style={{ backgroundColor: info.bg, color: info.fg, border: `1px solid ${info.border}` }}
    >
      <span
        aria-hidden="true"
        className="inline-flex h-4 min-w-4 items-center justify-center rounded-sm text-[10px] font-extrabold"
        style={{ backgroundColor: info.fg, color: info.bg }}
      >
        {glyph ?? <ExternalLink size={10} />}
      </span>
      <span className="truncate">{info.label}</span>
    </span>
  );
}

/** A link preceded by its marketplace tag. */
export function MarketplaceLink({ url, children }: { url: string; children?: React.ReactNode }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <MarketplaceTag url={url} />
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all text-accent-fg underline"
      >
        {children ?? url}
      </a>
    </span>
  );
}
