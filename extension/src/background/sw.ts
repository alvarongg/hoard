// Service worker: dueño único del token, del ciclo periódico y del alta guiada.
import { defaultClient, describeApiError } from "./client";
import { defaultExternalDeps, handleExternal } from "./external";
import { pushLog } from "./readLog";
import { checkOne, runCycle, type CycleSummary, type RunnerDeps, type RunnerState } from "./runner";
import { readPageInTab } from "./tabReader";
import { cleanWatchUrl } from "@/shared/adapters";
import { getSettings, setSettings } from "@/shared/settings";
import type { PendingWatch, Selectors, WatchCreate } from "@/types";

const ALARM_NAME = "hoard-pricewatch-cycle";
const CYCLE_MINUTES = 15;
const STATE_KEY = "runnerState";
const PENDING_KEY = "pendingWatch";
const PICKING_KEY = "picking";
const LAST_CYCLE_KEY = "lastCycle";
const RUNNING_STALE_MS = 30 * 60_000;

const client = defaultClient();
const version = chrome.runtime.getManifest().version;
let running = false;
let runningSince = 0;

async function loadState(): Promise<RunnerState> {
  const r = await chrome.storage.local.get(STATE_KEY);
  const s = r[STATE_KEY] as Partial<RunnerState> | undefined;
  return { failures: s?.failures ?? {}, lastByDomain: s?.lastByDomain ?? {} };
}

async function ensureAlarm(): Promise<void> {
  if (!(await chrome.alarms.get(ALARM_NAME))) {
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
  } finally {
    stop();
    running = false;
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
  }
}

async function refreshBadge(): Promise<void> {
  const r = await chrome.storage.local.get(PENDING_KEY);
  await chrome.action.setBadgeText({ text: r[PENDING_KEY] ? "1" : "" });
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
    case "setPaused":
      await setSettings({ paused: msg.paused });
      return { ok: true };
    default:
      return { ok: false, error: "mensaje desconocido" };
  }
}

chrome.runtime.onMessage.addListener((msg: InternalMessage, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== "string") return false;
  handleInternal(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  handleExternal(msg, sender, defaultExternalDeps(version)).then(sendResponse, () =>
    sendResponse({ ok: false, error: "bad_request" }),
  );
  return true;
});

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
