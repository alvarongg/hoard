// Captura de imágenes: menú contextual, inyección del panel y subida desde el service worker.
import type { ApiResult, CollectionOption, ImageTarget } from "@/types";
import { captureAndUpload, type CaptureDeps, type CaptureOutcome, type PageFetchResult } from "./imageUpload";

export const MENU_ID = "hoard-send-image";
export const MENU_TITLE = "Enviar a HOARD…";
/** Permiso opcional para leer imágenes de cualquier CDN (sin él solo se usa la vía de la página). */
export const IMAGE_ORIGINS = ["https://*/*", "http://*/*"];

export type CaptureMessage =
  | { type: "beginCapture"; tabId: number; preselect?: string[] }
  | { type: "imageTargets"; q: string; collectionId: string }
  | { type: "imageCollections" }
  | { type: "uploadImage"; itemId: string; url: string; pageUrl: string };

const CAPTURE_TYPES = new Set(["beginCapture", "imageTargets", "imageCollections", "uploadImage"]);

export interface CaptureApi {
  /** Devuelve null si el mensaje no es de captura. */
  handle(msg: { type: string }, senderTabId: number | null): Promise<unknown> | null;
  begin(tabId: number, preselect?: string[]): Promise<{ ok: boolean; error?: string }>;
  registerMenu(): void;
}

export interface CaptureClient extends CaptureDeps {
  client: CaptureDeps["client"] & {
    imageTargets(q: string, collectionId: string): Promise<ApiResult<ImageTarget[]>>;
    imageCollections(): Promise<ApiResult<CollectionOption[]>>;
  };
}

export function createCapture(deps: CaptureClient): CaptureApi {
  const fetchInPage = async (tabId: number, url: string): Promise<PageFetchResult> =>
    (await chrome.tabs.sendMessage(tabId, { type: "fetchInPage", url })) as PageFetchResult;
  const full: CaptureClient = { ...deps, fetchInPage };

  async function begin(tabId: number, preselect: string[] = []): Promise<{ ok: boolean; error?: string }> {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab.url || !/^https?:/.test(tab.url)) return { ok: false, error: "Abrí una página http(s) para capturar imágenes." };
      const hasPermission = await chrome.permissions.contains({ origins: IMAGE_ORIGINS });
      await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
      await chrome.tabs.sendMessage(tabId, { type: "startCapture", preselect, hasPermission });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: `No se pudo abrir el panel en esta página: ${String(e)}` };
    }
  }

  async function upload(msg: Extract<CaptureMessage, { type: "uploadImage" }>, tabId: number | null): Promise<CaptureOutcome> {
    return captureAndUpload(full, { itemId: msg.itemId, url: msg.url, pageUrl: msg.pageUrl, tabId });
  }

  return {
    begin,
    handle(raw, senderTabId) {
      if (!CAPTURE_TYPES.has(raw.type)) return null;
      const msg = raw as CaptureMessage;
      switch (msg.type) {
        case "beginCapture":
          return begin(msg.tabId, msg.preselect);
        case "imageTargets":
          return deps.client.imageTargets(msg.q, msg.collectionId);
        case "imageCollections":
          return deps.client.imageCollections();
        case "uploadImage":
          return upload(msg, senderTabId);
      }
    },
    registerMenu() {
      chrome.runtime.onInstalled.addListener(() => {
        chrome.contextMenus.create({ id: MENU_ID, title: MENU_TITLE, contexts: ["image"] }, () => void chrome.runtime.lastError);
      });
      chrome.contextMenus.onClicked.addListener((info, tab) => {
        if (info.menuItemId === MENU_ID && tab?.id !== undefined) void begin(tab.id, info.srcUrl ? [info.srcUrl] : []);
      });
    },
  };
}
