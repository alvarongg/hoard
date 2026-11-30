/** Stable id of the HOARD Price Watch extension (derived from its manifest key). */
export const EXTENSION_ID = "bdbfgefdhpomoooamadlglbchcknmiab";

interface ChromeRuntime {
  sendMessage: (
    id: string,
    message: unknown,
    callback: (response: unknown) => void,
  ) => void;
  lastError?: { message?: string };
}

function runtime(): ChromeRuntime | null {
  const c = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome;
  return c?.runtime?.sendMessage ? c.runtime : null;
}

function send(message: unknown): Promise<unknown> {
  return new Promise((resolve) => {
    const rt = runtime();
    if (!rt) return resolve(null);
    try {
      rt.sendMessage(EXTENSION_ID, message, (response) => {
        // Reading lastError marks it as handled (extension missing / origin not allowed).
        void rt.lastError;
        resolve(response ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

export interface ExtensionStatus {
  installed: boolean;
  linked: boolean;
  version?: string;
}

export async function pingExtension(): Promise<ExtensionStatus> {
  const r = (await send({ type: "ping" })) as
    | { ok?: boolean; linked?: boolean; version?: string }
    | null;
  if (!r || r.ok !== true) return { installed: false, linked: false };
  return { installed: true, linked: Boolean(r.linked), version: r.version };
}

/** Hands the credential to the extension (it keeps it in its service worker only). */
export async function linkExtension(secret: string, backend: string): Promise<boolean> {
  const r = (await send({ type: "link", token: secret, backend })) as { ok?: boolean } | null;
  return r?.ok === true;
}
