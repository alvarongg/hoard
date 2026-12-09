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

export type RecaptureField = "name" | "price" | "stock";

export type RecaptureFailure =
  /** No answer from the extension: not installed, or this origin is not allowed. */
  | "not_installed"
  /** The installed extension predates the recapture message (< 0.4.0). */
  | "outdated"
  | "forbidden"
  | "not_found"
  | "pricecharting"
  | "needs_permission"
  | "cannot_inject"
  | "no_link"
  | "bad_request";

export type RecaptureOutcome = { ok: true } | { ok: false; reason: RecaptureFailure; detail?: string };

const KNOWN_FAILURES: RecaptureFailure[] = [
  "forbidden", "not_found", "pricecharting", "needs_permission", "cannot_inject", "no_link", "bad_request",
];

/** Asks the extension to open the watch's page with its recapture panel (optionally on one field). */
export async function recaptureWatch(
  watchId: string,
  options: { url?: string; field?: RecaptureField } = {},
): Promise<RecaptureOutcome> {
  const message = {
    type: "recapture",
    watchId,
    ...(options.url ? { url: options.url } : {}),
    ...(options.field ? { field: options.field } : {}),
  };
  const r = (await send(message)) as { ok?: boolean; error?: string; detail?: string } | null;
  if (!r) return { ok: false, reason: "not_installed" };
  if (r.ok === true) return { ok: true };
  if (r.error === "bad_request" && /desconocido|unknown/i.test(r.detail ?? "")) return { ok: false, reason: "outdated" };
  const reason = KNOWN_FAILURES.find((k) => k === r.error) ?? "bad_request";
  return { ok: false, reason, detail: r.detail };
}

/** First extension version that understands the `recapture` message. */
export const MIN_RECAPTURE_VERSION = "0.4.0";

/** True when `version` (e.g. "0.3.0") is older than `minimum`. Unparseable versions count as outdated. */
export function isOlderVersion(version: string | undefined, minimum = MIN_RECAPTURE_VERSION): boolean {
  const parse = (v: string): number[] => v.split(".").map((n) => Number.parseInt(n, 10));
  if (!version) return true;
  const a = parse(version);
  const b = parse(minimum);
  if (a.some(Number.isNaN)) return true;
  for (let i = 0; i < b.length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff < 0;
  }
  return false;
}
