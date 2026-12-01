export type MarketplaceId =
  | "ebay"
  | "amazon"
  | "mercadolibre"
  | "zenmarket"
  | "marketplace"
  | "other";

export interface MarketplaceInfo {
  id: MarketplaceId;
  label: string;
  /** Representative background / text colors of the shop. */
  bg: string;
  fg: string;
  /** Shown as a border so a white tag stays visible. */
  border: string;
}

const INFO: Record<MarketplaceId, Omit<MarketplaceInfo, "id">> = {
  ebay: { label: "eBay", bg: "#e53238", fg: "#ffffff", border: "#e53238" },
  amazon: { label: "Amazon", bg: "#ff9900", fg: "#111111", border: "#ff9900" },
  mercadolibre: { label: "Mercado Libre", bg: "#ffe600", fg: "#2d3277", border: "#ffe600" },
  zenmarket: { label: "ZenMarket", bg: "#1d4ed8", fg: "#ffffff", border: "#1d4ed8" },
  marketplace: { label: "Marketplace", bg: "#ffffff", fg: "#1c1e21", border: "#9ca3af" },
  other: { label: "", bg: "#000000", fg: "#ffffff", border: "#000000" },
};

export function hostnameOf(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return "";
  }
}

const TLD = "(?:com|com?\\.[a-z]{2}|[a-z]{2})";
const matches = (host: string, root: string) => host === root || host.endsWith(`.${root}`);

/** Identify the shop of a link by its domain (never by guessing from text). */
export function detectMarketplace(url: string): MarketplaceInfo {
  const host = hostnameOf(url);
  let id: MarketplaceId = "other";
  if (new RegExp(`(^|\\.)ebay\\.${TLD}$`).test(host)) id = "ebay";
  else if (new RegExp(`(^|\\.)amazon\\.${TLD}$`).test(host) || matches(host, "amzn.to") || matches(host, "a.co"))
    id = "amazon";
  else if (new RegExp(`(^|\\.)(mercadolibre|mercadolivre)\\.${TLD}$`).test(host) || matches(host, "meli.la"))
    id = "mercadolibre";
  else if (matches(host, "zenmarket.jp")) id = "zenmarket";
  else if (
    (matches(host, "facebook.com") || matches(host, "fb.com")) &&
    pathOf(url).startsWith("/marketplace")
  )
    id = "marketplace";
  const base = INFO[id];
  return { id, ...base, label: id === "other" ? host || url : base.label };
}

/** Tag colours of a known shop by id (purchase-source selector). */
export function marketplaceById(id: MarketplaceId): MarketplaceInfo {
  return { id, ...INFO[id] };
}
