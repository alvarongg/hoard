/** Selector guardado por campo (contrato con el backend: css/xpath/sample/attr). */
export interface FieldSelector {
  css: string;
  xpath: string;
  sample: string;
  attr: null | "content";
}

export type FieldName = "name" | "price" | "stock";
export type Selectors = Partial<Record<FieldName, FieldSelector>>;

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
}

export interface ReadLogEntry {
  at: string;
  domain: string;
  ok: boolean;
  price: string;
  error: string;
}
