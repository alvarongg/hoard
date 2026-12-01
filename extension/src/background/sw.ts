// Service worker: dueño único del token, del ciclo periódico y del alta guiada.
import { createCapture } from "./capture";
import { defaultClient, describeApiError } from "./client";
import { defaultExternalDeps, handleExternal } from "./external";
import { loadLog, pushLog } from "./readLog";
import { checkOne, runCycle, type CycleSummary, type RunnerDeps, type RunnerState } from "./runner";
import { readPageInTab } from "./tabReader";
import { cleanWatchUrl } from "@/shared/adapters";
import { computeBadge, CYCLE_MINUTES, originOf } from "@/shared/watchStatus";
import { getSettings, setSettings } from "@/shared/settings";
import type { PendingWatch, Selectors, WatchCreate } from "@/types";

const ALARM_NAME = "hoard-pricewatch-cycle";

const STATE_KEY = "runnerState";
const PENDING_KEY = "pendingWatch";
const PICKING_KEY = "picking";
const LAST_CYCLE_KEY = "lastCycle";
const RUNNING_STALE_MS = 30 * 60_000;

export interface Diagnosis {
  linked: boolean;
  paused: boolean;
  backend: string;
  running: boolean;
  last: (CycleSummary & { at: string }) | null;
  nextRunAt: number | null;
  pendingAlta: boolean;
  missingOrigins: string[];
  errors: number;
  apiError: boolean;
  apiErrorText?: string;
  watchCount: number;
}

const client = defaultClient();
const capture = createCapture({ fetchFn: (...a) => fetch(...a), fetchInPage: async () => ({ ok: false, error: "n/a" }), client });
const version = chrome.runtime.getManifest().version;
let running = false;
let runningSince = 0;

async function loadState(): Promise<RunnerState> {
  const r = await chrome.storage.local.get(STATE_KEY);
  const s = r[STATE_KEY] as Partial<RunnerState> | undefined;
  return { failures: s?.failures ?? {}, lastByDomain: s?.lastByDomain ?? {} };
}

async function ensureAlarm(): Promise<void> {
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing || existing.periodInMinutes !== CYCLE_MINUTES) {
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: CYCLE_MINUTES, delayInMinutes: 1 });
  }
}

const deps: RunnerDeps = {
  client,
  readPage: readPageInTab,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  random: Math.random,
  now: Date.now,
  loadState,
  saveState: (s) => chrome.storage.local.set({ [STATE_KEY]: s }),
  isPaused: async () => (await getSettings()).paused,
  log: pushLog,
};

/** MV3 mata el service worker tras ~30 s sin actividad: una llamada a la API lo mantiene vivo mientras revisa. */
function keepAlive(): () => void {
  const t = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  return () => clearInterval(t);
}

async function cycle(): Promise<CycleSummary | { skipped: "already_running" }> {
  if (running && Date.now() - runningSince < RUNNING_STALE_MS) return { skipped: "already_running" };
  running = true;
  runningSince = Date.now();
  const stop = keepAlive();
  try {
    const summary = await runCycle(deps);
    await chrome.storage.local.set({ [LAST_CYCLE_KEY]: { at: new Date().toISOString(), ...summary } });
    return summary;
  } catch (e) {
    const error = String(e).slice(0, 300);
    const failed: CycleSummary = { processed: 0, ok: 0, failed: 0, deferred: 0, error };
    await chrome.storage.local.set({ [LAST_CYCLE_KEY]: { at: new Date().toISOString(), ...failed } });
    await pushLog({ at: new Date().toISOString(), domain: "(ciclo)", ok: false, price: "", error: `el ciclo falló: ${error}` });
    return failed;
  } finally {
    stop();
    running = false;
    await refreshBadge();
  }
}

async function checkWatch(id: string): Promise<{ ok: boolean; error?: string; price?: string }> {
  if (running && Date.now() - runningSince < RUNNING_STALE_MS) return { ok: false, error: "hay un ciclo en curso; probá en unos minutos" };
  running = true;
  runningSince = Date.now();
  const stop = keepAlive();
  try {
    return await checkOne(deps, id);
  } finally {
    stop();
    running = false;
    await refreshBadge();
  }
}

/** Estado para el popup y el badge: permisos faltantes, errores y último/próximo ciclo. */
async function diagnose(): Promise<Diagnosis> {
  const s = await getSettings();
  const store = await chrome.storage.local.get([PENDING_KEY, LAST_CYCLE_KEY]);
  const alarm = await chrome.alarms.get(ALARM_NAME);
  const base = {
    linked: Boolean(s.token),
    paused: s.paused,
    backend: s.backendUrl,
    running,
    last: (store[LAST_CYCLE_KEY] as Diagnosis["last"]) ?? null,
    nextRunAt: alarm?.scheduledTime ?? null,
    pendingAlta: Boolean(store[PENDING_KEY]),
  };
  if (!base.linked) return { ...base, missingOrigins: [], errors: 0, apiError: false, watchCount: 0 };
  const listed = await client.watches();
  if (!listed.ok) return { ...base, missingOrigins: [], errors: 0, apiError: true, apiErrorText: describeApiError(listed), watchCount: 0 };
  const active = listed.data.filter((w) => w.enabled);
  const origins = [...new Set(active.map((w) => originOf(w.url)))];
  const missingOrigins: string[] = [];
  for (const o of origins) if (!(await chrome.permissions.contains({ origins: [o] }))) missingOrigins.push(o);
  const errors = active.filter((w) => w.last_status === "error" && !missingOrigins.includes(originOf(w.url))).length;
  return { ...base, missingOrigins, errors, apiError: false, watchCount: active.length };
}

async function refreshBadge(): Promise<void> {
  try {
    const d = await diagnose();
    const badge = computeBadge({ linked: d.linked, pendingAlta: d.pendingAlta, missingPermissions: d.missingOrigins.length, errors: d.errors, apiError: d.apiError });
    await chrome.action.setBadgeText({ text: badge.text });
    await chrome.action.setBadgeBackgroundColor({ color: badge.color });
  } catch {
    // El badge es informativo: nunca debe romper un ciclo.
  }
}

async function beginWatch(msg: { tabId: number; url: string; itemId: string; title: string }): Promise<{ ok: boolean; error?: string }> {
  // Se conservan los parámetros de variante (color, talle, sku…); se quitan tracking y fragmento.
  await chrome.storage.local.set({ [PICKING_KEY]: { itemId: msg.itemId, title: msg.title, url: cleanWatchUrl(msg.url), tabId: msg.tabId } });
  try {
    await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ["content.js"] });
    await chrome.tabs.sendMessage(msg.tabId, { type: "startPick", title: msg.title });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `No se pudo iniciar la selección en esta página: ${String(e)}` };
  }
}

async function finishPick(selectors: Selectors): Promise<{ ok: boolean }> {
  const r = await chrome.storage.local.get(PICKING_KEY);
  const p = r[PICKING_KEY] as { itemId: string; title: string; url: string } | undefined;
  if (!p || !selectors.price) return { ok: false };
  const pending: PendingWatch = { wishlist_item_id: p.itemId, item_title: p.title, url: p.url, selectors };
  await chrome.storage.local.set({ [PENDING_KEY]: pending });
  await chrome.storage.local.remove(PICKING_KEY);
  await refreshBadge();
  return { ok: true };
}

async function savePending(opts: { interval: number; currency: string | null }): Promise<{ ok: boolean; error?: string }> {
  const r = await chrome.storage.local.get(PENDING_KEY);
  const p = r[PENDING_KEY] as PendingWatch | undefined;
  if (!p) return { ok: false, error: "No hay un alta pendiente." };
  const body: WatchCreate = {
    wishlist_item_id: p.wishlist_item_id,
    url: p.url,
    selectors: p.selectors,
    interval_minutes: opts.interval,
    currency_hint: opts.currency,
  };
  const res = await client.createWatch(body);
  if (!res.ok) return { ok: false, error: describeApiError(res) };
  await chrome.storage.local.remove(PENDING_KEY);
  await refreshBadge();
  // No esperar al próximo ciclo: el watch nuevo se escanea ya (sin bloquear la respuesta).
  void cycle();
  return { ok: true };
}

type InternalMessage =
  | { type: "ping" }
  | { type: "wishlist"; q: string }
  | { type: "beginWatch"; tabId: number; url: string; itemId: string; title: string }
  | { type: "pickDone"; selectors: Selectors }
  | { type: "pickCancel" }
  | { type: "getPending" }
  | { type: "discardPending" }
  | { type: "savePending"; interval: number; currency: string | null }
  | { type: "checkNow" }
  | { type: "watches" }
  | { type: "checkOne"; id: string }
  | { type: "status" }
  | { type: "diagnose" }
  | { type: "log" }
  | { type: "setPaused"; paused: boolean };

async function handleInternal(msg: InternalMessage): Promise<unknown> {
  switch (msg.type) {
    case "ping":
      return client.ping();
    case "wishlist":
      return client.wishlist(msg.q);
    case "beginWatch":
      return beginWatch(msg);
    case "pickDone":
      return finishPick(msg.selectors);
    case "pickCancel":
      await chrome.storage.local.remove(PICKING_KEY);
      return { ok: true };
    case "getPending":
      return (await chrome.storage.local.get(PENDING_KEY))[PENDING_KEY] ?? null;
    case "discardPending":
      await chrome.storage.local.remove(PENDING_KEY);
      await refreshBadge();
      return { ok: true };
    case "savePending":
      return savePending(msg);
    case "checkNow":
      return cycle();
    case "watches":
      return client.watches();
    case "checkOne":
      return checkWatch(msg.id);
    case "status": {
      const s = await getSettings();
      const last = (await chrome.storage.local.get(LAST_CYCLE_KEY))[LAST_CYCLE_KEY] ?? null;
      return { linked: Boolean(s.token), paused: s.paused, backend: s.backendUrl, running, last };
    }
    case "diagnose":
      return diagnose();
    case "log":
      return loadLog();
    case "setPaused":
      await setSettings({ paused: msg.paused });
      return { ok: true };
    default:
      return { ok: false, error: "mensaje desconocido" };
  }
}

chrome.runtime.onMessage.addListener((msg: InternalMessage, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== "string") return false;
  const captured = capture.handle(msg, sender.tab?.id ?? null);
  if (captured) {
    captured.then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  handleInternal(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  handleExternal(msg, sender, defaultExternalDeps(version)).then(sendResponse, () =>
    sendResponse({ ok: false, error: "bad_request" }),
  );
  return true;
});

capture.registerMenu();
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) void cycle();
});
chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarm();
  void refreshBadge();
});
chrome.runtime.onStartup.addListener(() => {
  void ensureAlarm();
  void cycle();
});
void ensureAlarm();
