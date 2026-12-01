/** Selector guardado por campo (contrato con el backend: css/xpath/sample/attr). */
export interface FieldSelector {
  css: string;
  xpath: string;
  sample: string;
  attr: null | "content";
}

export type FieldName = "name" | "price" | "stock";
export type Selectors = Partial<Record<FieldName, FieldSelector>> & {
  /** Campos extra con nombre (p. ej. PriceCharting: loose/cib/new/graded/...). */
  extra?: Record<string, FieldSelector>;
  /** Adaptador de sitio (p. ej. "pricecharting"). */
  adapter?: string;
};

export interface WishlistOption {
  id: string;
  title: string;
  max_price: string | null;
  currency: string | null;
}

export interface Watch {
  id: string;
  wishlist_item_id: string;
  url: string;
  domain: string;
  selectors: Selectors;
  interval_minutes: number;
  enabled: boolean;
  currency_hint: string | null;
  last_checked_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_name: string | null;
  last_price: string | null;
  last_currency: string | null;
  last_in_stock: boolean | null;
  item_title: string;
  due: boolean;
}

export interface WatchCreate {
  wishlist_item_id: string;
  url: string;
  selectors: Selectors;
  interval_minutes: number;
  currency_hint: string | null;
}

export interface ObservationBody {
  ok: boolean;
  error?: string;
  name_text?: string;
  price_text?: string;
  stock_text?: string;
  /** Textos por clave (PriceCharting); el backend los interpreta. */
  extra_texts?: Record<string, string>;
  /** Página de producto a la que se llegó desde una búsqueda. */
  resolved_url?: string;
  /** Lecturas separadas (el backend hoy las ignora; sirven para diagnóstico). */
  structured_price_text?: string;
  picked_price_text?: string;
}

export interface PingResponse {
  ok: boolean;
  user: string;
  fx: { rate_type: string; side: string; display: string };
}

export type ApiErrorKind =
  | "no_token"
  | "network"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation"
  | "server";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorKind; status?: number; detail?: string };

/** Alta pendiente de confirmar en el popup. */
export interface PendingWatch {
  wishlist_item_id: string;
  item_title: string;
  url: string;
  selectors: Selectors;
}

/** Resultado de leer una página (devuelto por extractInPage). */
export interface PageReading {
  nameText: string;
  priceText: string;
  stockText: string;
  priceFound: boolean;
  hasPassword: boolean;
  finalUrl: string;
  /** Datos estructurados (JSON-LD/microdata/meta) leídos en esta revisión. */
  structured?: StructuredReading | null;
  extraTexts?: Record<string, string>;
  /** Señal de stock deducida del DOM: botones de compra, "agotado", etc. */
  stockHint?: "in" | "out" | "";
  /** Página de desafío anti-bot (Cloudflare, captcha...). Nunca se intenta resolver. */
  challenge?: boolean;
  /** En una búsqueda de PriceCharting: URL de la mejor coincidencia. */
  searchHit?: string;
  /** URL final del producto si se llegó desde una página de búsqueda. */
  resolvedUrl?: string;
  /** Aviso de variantes: la página ofrece varios precios distintos. */
  multiPrice?: boolean;
}

export interface StructuredReading {
  name: string;
  /** Precio normalizado, p. ej. "1299.00". */
  price: string;
  currency: string;
  /** Disponibilidad en palabras ("In stock", "Out of stock", ...). */
  availability: string;
  /** Varias ofertas con precios distintos: no se puede asociar a la variante. */
  ambiguous: boolean;
  source: string;
}

export interface ReadLogEntry {
  at: string;
  domain: string;
  ok: boolean;
  price: string;
  error: string;
}

/** Ítem de la wishlist que puede recibir una imagen. */
export interface ImageTarget {
  id: string;
  title: string;
  pending_images: number;
}

export interface CollectionOption {
  id: string;
  name: string;
}

export interface ImageMeta {
  /** URL de la imagen en la web de origen (atribución). */
  originUrl: string;
  /** Página donde se vio. */
  pageUrl: string;
}
