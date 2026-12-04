// Adaptadores por sitio: selectores de respaldo para tiendas conocidas.
// Se usan cuando el watch no trae selector propio o el guardado ya no
// encuentra el elemento. Los datos estructurados (JSON-LD/microdata) se leen
// siempre, antes que cualquiera de estos selectores.
import type { FieldSelector, Selectors } from "@/types";

const fs = (css: string, attr: FieldSelector["attr"] = null): FieldSelector => ({ css, xpath: "", sample: "", attr });

export interface Adapter {
  id: string;
  match(url: URL): boolean;
  selectors: Selectors;
}

const host = (u: URL): string => u.hostname.toLowerCase();

export const PRICECHARTING_SELECTORS: Selectors = {
  adapter: "pricecharting",
  name: fs("h1#product_name"),
  price: fs("#complete_price .price"),
  extra: {
    loose: fs("#used_price .price"),
    cib: fs("#complete_price .price"),
    new: fs("#new_price .price"),
    graded: fs("#graded_price .price"),
    box_only: fs("#box_only_price .price"),
    manual_only: fs("#manual_only_price .price"),
  },
};

export const ADAPTERS: Adapter[] = [
  {
    id: "mercadolibre",
    match: (u) => /(^|\.)mercado(libre|livre)\.[a-z.]+$/.test(host(u)),
    selectors: {
      name: fs("h1.ui-pdp-title"),
      price: fs(".ui-pdp-price__second-line .andes-money-amount"),
      stock: fs(".ui-pdp-buybox__quantity, .ui-pdp-stock-information"),
    },
  },
  {
    id: "ebay",
    match: (u) => /(^|\.)ebay\.[a-z.]+$/.test(host(u)),
    selectors: {
      name: fs("h1.x-item-title__mainTitle .ux-textspans, h1[data-testid='x-item-title']"),
      price: fs(".x-price-primary .ux-textspans, [data-testid='x-price-primary']"),
      stock: fs(".x-quantity__availability, #qtyAvailability"),
    },
  },
  {
    id: "amazon",
    match: (u) => /(^|\.)amazon\.[a-z.]+$/.test(host(u)),
    selectors: {
      name: fs("#productTitle"),
      price: fs("#corePrice_feature_div .a-price .a-offscreen, #corePriceDisplay_desktop_feature_div .a-price .a-offscreen, #priceblock_ourprice, #priceblock_dealprice"),
      stock: fs("#availability"),
    },
  },
  {
    id: "zenmarket",
    match: (u) => /(^|\.)zenmarket\.jp$/.test(host(u)),
    selectors: {
      name: fs("h1"),
      price: fs(".item-price, .price-container .price, [class*='price']"),
      stock: fs(".item-status, .stock-status, [class*='status']"),
    },
  },
  {
    id: "pricecharting",
    match: (u) => /(^|\.)pricecharting\.com$/.test(host(u)),
    selectors: PRICECHARTING_SELECTORS,
  },
];

export function adapterFor(url: string, selectors?: Selectors): Adapter | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (selectors?.adapter) {
    const byId = ADAPTERS.find((a) => a.id === selectors.adapter);
    if (byId) return byId;
  }
  return ADAPTERS.find((a) => a.match(u)) ?? null;
}

/** Selectores de respaldo para un watch: los del adaptador, más el `extra` guardado. */
export function fallbackFor(url: string, selectors: Selectors): Selectors {
  const a = adapterFor(url, selectors);
  if (!a) return {};
  return { ...a.selectors, ...(selectors.extra ? { extra: selectors.extra } : {}), adapter: a.id };
}

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|msclkid|igshid|mc_[a-z]+|_ga|ref|ref_|tag|tracking_id|matt_[a-z_]+|polycard_client|searchVariation|position|search_layout|_trk[a-z]*|trk|entry_path)$/i;

/** Quita parámetros de tracking y fragmento, conserva los de variante (color, talle, sku…). */
export function cleanWatchUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of Array.from(u.searchParams.keys())) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.hash = "";
    return u.toString();
  } catch {
    return raw;
  }
}
