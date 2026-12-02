// Lectura de una URL en una pestaña inactiva del navegador del usuario.
// Solo lee: no hace clic ni envía formularios. Cierra la pestaña SIEMPRE.
import { fallbackFor } from "@/shared/adapters";
import { NO_PERMISSION } from "./runner";
import { extractInPage } from "@/shared/extract";
import type { PageReading, Watch } from "@/types";

export const LOAD_TIMEOUT_MS = 45_000;
export const PRICE_WAIT_MS = 15_000;
export const TEXT_CAP = 300;

export function waitForComplete(tabId: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("la página tardó demasiado en cargar")), timeoutMs);
    const listener = (id: number, info: chrome.tabs.TabChangeInfo): void => {
      if (id === tabId && info.status === "complete") finish();
    };
    function finish(err?: Error): void {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      if (err) reject(err);
      else resolve();
    }
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId).then((t) => t.status === "complete" && finish(), () => undefined);
  });
}

async function extract(tabId: number, watch: Watch): Promise<PageReading> {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: extractInPage,
    args: [watch.selectors, PRICE_WAIT_MS, TEXT_CAP, { fallback: fallbackFor(watch.url, watch.selectors), title: watch.item_title, stockRegex: watch.selectors.stock_pattern?.regex }],
  });
  if (!res?.result) throw new Error("la página no devolvió datos");
  return res.result as PageReading;
}

export async function readPageInTab(watch: Watch): Promise<PageReading> {
  const origin = `${new URL(watch.url).origin}/*`;
  if (!(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new Error(`${NO_PERMISSION} ${origin}`);
  }
  const tab = await chrome.tabs.create({ url: watch.url, active: false });
  const tabId = tab.id;
  if (tabId === undefined) throw new Error("no se pudo abrir la pestaña");
  try {
    await chrome.tabs.update(tabId, { muted: true }).catch(() => undefined);
    await waitForComplete(tabId, LOAD_TIMEOUT_MS);
    let reading = await extract(tabId, watch);

    // PriceCharting: de la lista de resultados a la mejor coincidencia (mismo sitio).
    if (reading.searchHit && !reading.priceFound && sameSite(reading.searchHit, watch.url)) {
      await chrome.tabs.update(tabId, { url: reading.searchHit });
      await waitForComplete(tabId, LOAD_TIMEOUT_MS);
      reading = await extract(tabId, watch);
    }
    if (watch.selectors.adapter === "pricecharting" && isProductPage(reading.finalUrl) && reading.finalUrl !== watch.url) {
      reading.resolvedUrl = reading.finalUrl;
    }
    return reading;
  } finally {
    await chrome.tabs.remove(tabId).catch(() => undefined);
  }
}

function sameSite(a: string, b: string): boolean {
  try {
    return new URL(a).hostname === new URL(b).hostname;
  } catch {
    return false;
  }
}

/** Página de producto de PriceCharting: /game/<consola>/<nombre> (no /search-products). */
export function isProductPage(url: string): boolean {
  try {
    return /^\/(game|console|offer)\//.test(new URL(url).pathname);
  } catch {
    return false;
  }
}
