// Lectura de una URL en una pestaña inactiva del navegador del usuario.
// Solo lee: no hace clic ni envía formularios. Cierra la pestaña SIEMPRE.
import { extractInPage } from "@/shared/extract";
import type { PageReading, Watch } from "@/types";

export const LOAD_TIMEOUT_MS = 45_000;
export const PRICE_WAIT_MS = 15_000;
export const TEXT_CAP = 300;

function waitForComplete(tabId: number, timeoutMs: number): Promise<void> {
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

export async function readPageInTab(watch: Watch): Promise<PageReading> {
  const origin = `${new URL(watch.url).origin}/*`;
  if (!(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new Error(`sin permiso para ${origin}`);
  }
  const tab = await chrome.tabs.create({ url: watch.url, active: false });
  const tabId = tab.id;
  if (tabId === undefined) throw new Error("no se pudo abrir la pestaña");
  try {
    await waitForComplete(tabId, LOAD_TIMEOUT_MS);
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: extractInPage,
      args: [watch.selectors, PRICE_WAIT_MS, TEXT_CAP],
    });
    if (!res?.result) throw new Error("la página no devolvió datos");
    return res.result as PageReading;
  } finally {
    await chrome.tabs.remove(tabId).catch(() => undefined);
  }
}
