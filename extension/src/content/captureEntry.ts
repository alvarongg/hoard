// Mensajes del service worker hacia el content script para la captura de imágenes.
import { CaptureOverlay } from "./captureOverlay";
import { fetchInPage } from "./pageFetch";

interface CaptureMessage {
  type?: string;
  url?: string;
  preselect?: string[];
  hasPermission?: boolean;
}

let overlay: CaptureOverlay | null = null;

export function registerCapture(): void {
  chrome.runtime.onMessage.addListener((msg: CaptureMessage, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (msg?.type === "startCapture") {
      overlay?.close();
      overlay = new CaptureOverlay(
        { send: (m) => chrome.runtime.sendMessage(m), doc: document, pageUrl: location.href },
        { preselect: msg.preselect ?? [], hasPermission: msg.hasPermission ?? false },
      );
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === "fetchInPage" && msg.url) {
      void fetchInPage(msg.url).then(sendResponse);
      return true;
    }
    return false;
  });
}
