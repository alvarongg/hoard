// Recaptura de selectores de un watch existente: abre/enfoca la pestaña, inyecta el panel y guarda.
// Toda la E/S va por `deps` para poder probarla sin navegador. El popup y la app web solo orquestan.
import { cleanWatchUrl } from "@/shared/adapters";
import { fieldsOf, buildRecapturePatch, type RecaptureRequest } from "@/shared/recapture";
import { t, type MessageKey } from "@/shared/i18n";
import type { TestReadResult } from "./testRead";
import type { ApiResult, FieldSelector, NumberFormat, PreviewResponse, RecaptureInit, Watch, WatchPatch } from "@/types";

export const SESSION_KEY = "recaptureSession";
export const NO_CHANGES = "No hay cambios para guardar.";

export interface RecaptureSession {
  watchId: string;
  tabId: number;
  url: string;
  field?: string;
  /** Falta el permiso del sitio: el popup ofrece "Permitir sitio y empezar" (necesita un gesto del usuario). */
  pendingPermission?: boolean;
}

export type BeginError = "not_found" | "pricecharting" | "bad_url" | "needs_permission" | "cannot_inject" | "no_link" | "bad_request";
export type BeginResult = { ok: true; tabId: number } | { ok: false; error: BeginError; detail?: string };

export interface RecaptureDeps {
  listWatches(): Promise<ApiResult<Watch[]>>;
  savePatch(id: string, patch: WatchPatch): Promise<{ ok: boolean; error?: string }>;
  testWatch(id: string): Promise<TestReadResult | { ok: false; error: string }>;
  recheck(id: string): void;
  preview(body: object): Promise<ApiResult<PreviewResponse>>;
  getSession(): Promise<RecaptureSession | null>;
  setSession(s: RecaptureSession | null): Promise<void>;
  /** Pestaña ya abierta en esa URL (sin hash), o null. */
  findTab(url: string): Promise<number | null>;
  openTab(url: string): Promise<number | null>;
  focusTab(tabId: number): Promise<void>;
  waitComplete(tabId: number): Promise<void>;
  hasPermission(origin: string): Promise<boolean>;
  inject(tabId: number): Promise<void>;
  send(tabId: number, msg: object): Promise<void>;
}

export interface SaveMessage {
  watchId: string;
  drafts: Record<string, FieldSelector | null>;
  currency: string;
  numberFormat: NumberFormat;
  stockRegex: string;
  url?: string;
}

export interface SaveResult {
  ok: boolean;
  nothing?: boolean;
  error?: string;
  test?: TestReadResult | { ok: false; error: string };
}

const originGlob = (url: string): string => `${new URL(url).origin}/*`;

export function errorText(error: BeginError, detail = "", origin = ""): string {
  const key = `err.${error}` as MessageKey;
  return t(key, { detail, origin });
}

function buildInit(watch: Watch, url: string, field?: string): RecaptureInit {
  return {
    watchId: watch.id,
    label: watch.label || watch.domain,
    itemTitle: watch.item_title,
    savedUrl: watch.url,
    url,
    selectors: watch.selectors,
    currencyOverride: watch.currency_override ?? "",
    numberFormat: watch.number_format ?? "auto",
    stockRegex: watch.selectors.stock_pattern?.regex ?? "",
    fields: fieldsOf(watch.selectors),
    ...(field ? { field } : {}),
  };
}

export function createRecapture(deps: RecaptureDeps) {
  async function findWatch(id: string): Promise<{ watch: Watch } | { error: BeginError }> {
    const listed = await deps.listWatches();
    if (!listed.ok) return { error: listed.error === "no_token" ? "no_link" : "not_found" };
    const watch = listed.data.find((w) => w.id === id);
    return watch ? { watch } : { error: "not_found" };
  }

  async function start(tabId: number, watch: Watch, url: string, field?: string): Promise<BeginResult> {
    try {
      await deps.inject(tabId);
      await deps.send(tabId, { type: "startRecapture", init: buildInit(watch, url, field) });
      return { ok: true, tabId };
    } catch (e) {
      return { ok: false, error: "cannot_inject", detail: String(e instanceof Error ? e.message : e).slice(0, 200) };
    }
  }

  async function begin(req: RecaptureRequest): Promise<BeginResult> {
    const found = await findWatch(req.watchId);
    if ("error" in found) return { ok: false, error: found.error };
    const { watch } = found;
    if (watch.selectors.adapter === "pricecharting") return { ok: false, error: "pricecharting" };
    let url: string;
    try {
      url = cleanWatchUrl(req.url ?? watch.url);
      new URL(url);
    } catch {
      return { ok: false, error: "bad_url" };
    }
    let tabId = await deps.findTab(url);
    if (tabId !== null) await deps.focusTab(tabId);
    else {
      tabId = await deps.openTab(url);
      if (tabId === null) return { ok: false, error: "cannot_inject", detail: "no se pudo abrir la pestaña" };
      await deps.waitComplete(tabId).catch(() => undefined);
    }
    const session: RecaptureSession = { watchId: watch.id, tabId, url, ...(req.field ? { field: req.field } : {}) };
    if (!(await deps.hasPermission(originGlob(url)))) {
      await deps.setSession({ ...session, pendingPermission: true });
      return { ok: false, error: "needs_permission", detail: new URL(url).origin };
    }
    await deps.setSession(session);
    return start(tabId, watch, url, req.field);
  }

  /** Tras conceder el permiso en el popup (gesto del usuario): arranca la recaptura pendiente. */
  async function resume(): Promise<BeginResult> {
    const s = await deps.getSession();
    if (!s) return { ok: false, error: "bad_request" };
    const found = await findWatch(s.watchId);
    if ("error" in found) return { ok: false, error: found.error };
    if (!(await deps.hasPermission(originGlob(s.url)))) return { ok: false, error: "needs_permission", detail: new URL(s.url).origin };
    await deps.setSession({ watchId: s.watchId, tabId: s.tabId, url: s.url, ...(s.field ? { field: s.field } : {}) });
    await deps.focusTab(s.tabId);
    return start(s.tabId, found.watch, s.url, s.field);
  }

  async function pending(): Promise<{ watchId: string; label: string; origin: string } | null> {
    const s = await deps.getSession();
    if (!s?.pendingPermission) return null;
    const found = await findWatch(s.watchId);
    if ("error" in found) return null;
    return { watchId: s.watchId, label: found.watch.label || found.watch.domain, origin: new URL(s.url).origin };
  }

  async function save(msg: SaveMessage): Promise<SaveResult> {
    const found = await findWatch(msg.watchId);
    if ("error" in found) return { ok: false, error: errorText(found.error) };
    const built = buildRecapturePatch(found.watch, msg);
    if (!built.ok) return built.error === NO_CHANGES ? { ok: true, nothing: true } : { ok: false, error: built.error };
    const saved = await deps.savePatch(found.watch.id, built.patch);
    if (!saved.ok) return { ok: false, error: saved.error ?? "error" };
    const test = await deps.testWatch(found.watch.id);
    deps.recheck(found.watch.id);
    return { ok: true, test };
  }

  /** Reabre el panel si la pestaña recargó o navegó dentro del sitio. */
  async function onTabComplete(tabId: number): Promise<void> {
    const s = await deps.getSession();
    if (!s || s.tabId !== tabId || s.pendingPermission) return;
    const found = await findWatch(s.watchId);
    if ("error" in found) return;
    if (!(await deps.hasPermission(originGlob(s.url)))) return;
    await start(tabId, found.watch, s.url, undefined);
  }

  async function onTabRemoved(tabId: number): Promise<void> {
    const s = await deps.getSession();
    if (s?.tabId === tabId) await deps.setSession(null);
  }

  return { begin, resume, pending, save, onTabComplete, onTabRemoved, close: () => deps.setSession(null), preview: (b: object) => deps.preview(b) };
}

export type Recapture = ReturnType<typeof createRecapture>;
