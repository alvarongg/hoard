// Cliente de la API de HOARD usado por el service worker (único que ve el token).
import { getSettings, normalizeBackend } from "@/shared/settings";
import type {
  ApiErrorKind,
  CollectionOption,
  ImageMeta,
  ImageTarget,
  ApiResult,
  ObservationBody,
  PingResponse,
  PreviewResponse,
  Watch,
  WatchCreate,
  WatchPatch,
  WishlistOption,
} from "@/types";

export interface ClientDeps {
  fetchFn: typeof fetch;
  loadSettings: () => Promise<{ backendUrl: string; token: string }>;
}

const ERROR_BY_STATUS: Record<number, ApiErrorKind> = {
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  422: "validation",
};
export const MAX_ERROR_CHARS = 500;

export class HoardClient {
  constructor(private deps: ClientDeps) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
    const { backendUrl, token } = await this.deps.loadSettings();
    if (!token) return { ok: false, error: "no_token" };
    let resp: Response;
    try {
      resp = await this.deps.fetchFn(`${normalizeBackend(backendUrl)}/api${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      });
    } catch (e) {
      return { ok: false, error: "network", detail: String(e).slice(0, MAX_ERROR_CHARS) };
    }
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      return { ok: false, error: ERROR_BY_STATUS[resp.status] ?? "server", status: resp.status, detail: detail.slice(0, MAX_ERROR_CHARS) };
    }
    try {
      return { ok: true, data: (await resp.json()) as T };
    } catch (e) {
      return { ok: false, error: "server", status: resp.status, detail: String(e) };
    }
  }

  private post<T>(path: string, body: unknown): Promise<ApiResult<T>> {
    return this.request<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  ping(): Promise<ApiResult<PingResponse>> {
    return this.request("/extension/ping");
  }

  wishlist(q: string): Promise<ApiResult<WishlistOption[]>> {
    return this.request(`/extension/wishlist?q=${encodeURIComponent(q)}`);
  }

  imageTargets(q: string, collectionId: string): Promise<ApiResult<ImageTarget[]>> {
    const params = new URLSearchParams({ q });
    if (collectionId) params.set("collection_id", collectionId);
    return this.request(`/extension/image-targets?${params}`);
  }

  imageCollections(): Promise<ApiResult<CollectionOption[]>> {
    return this.request("/extension/image-collections");
  }

  /** Sube los bytes de una imagen al catálogo del ítem de wishlist (queda sin clasificar). */
  uploadImage(itemId: string, blob: Blob, fileName: string, meta: ImageMeta): Promise<ApiResult<unknown>> {
    const form = new FormData();
    form.append("file", blob, fileName);
    if (meta.originUrl) form.append("origin_url", meta.originUrl);
    if (meta.pageUrl) form.append("page_url", meta.pageUrl);
    return this.request(`/extension/wishlist/${encodeURIComponent(itemId)}/images`, { method: "POST", body: form });
  }

  watches(): Promise<ApiResult<Watch[]>> {
    return this.request("/extension/watches");
  }

  createWatch(body: WatchCreate): Promise<ApiResult<Watch>> {
    return this.post("/extension/watches", body);
  }

  /** Edita un watch existente; si cambia qué significa una lectura, el backend pide releer ya. */
  updateWatch(watchId: string, patch: WatchPatch): Promise<ApiResult<Watch>> {
    return this.request(`/extension/watches/${encodeURIComponent(watchId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  /** Cómo interpreta la app un precio/stock leído (no guarda nada). */
  preview(body: object): Promise<ApiResult<PreviewResponse>> {
    return this.post("/extension/preview", body);
  }

  observation(watchId: string, body: ObservationBody): Promise<ApiResult<unknown>> {
    const safe: ObservationBody = body.error ? { ...body, error: body.error.slice(0, MAX_ERROR_CHARS) } : body;
    return this.post(`/extension/watches/${encodeURIComponent(watchId)}/observations`, safe);
  }
}

export function defaultClient(): HoardClient {
  return new HoardClient({
    fetchFn: (...args) => fetch(...args),
    loadSettings: async () => {
      const s = await getSettings();
      return { backendUrl: s.backendUrl, token: s.token };
    },
  });
}

/** Mensaje en español para un error de API. */
export function describeApiError(e: { error: ApiErrorKind; status?: number; detail?: string }): string {
  switch (e.error) {
    case "no_token":
      return "La extensión no está vinculada. Vinculala desde Opciones.";
    case "unauthorized":
      return "Token inválido o vencido: re-vinculá la extensión.";
    case "forbidden":
      return "El token no tiene permiso para la extensión (scope).";
    case "not_found":
      return "No encontrado en el backend.";
    case "validation":
      return `Datos inválidos: ${e.detail ?? ""}`.trim();
    case "network":
      return `No se pudo conectar al backend. ${e.detail ?? ""}`.trim();
    default:
      return `Error del servidor (${e.status ?? "?"}).`;
  }
}
