// Mensajes externos: app HOARD → extensión (chrome.runtime.sendMessage(EXT_ID, msg)).
//   {type:"ping"}                 → {ok:true, version, linked, backend}
//   {type:"link", token, backend} → {ok:true}
//   {type:"recapture", watchId, url?, field?} → abre la pestaña del watch e inicia el panel de recaptura
// Siempre se valida sender.origin contra la lista permitida.
import { isAllowedOrigin } from "@/shared/origins";
import { getSettings, normalizeBackend, setSettings } from "@/shared/settings";
import { parseRecaptureRequest, type RecaptureRequest } from "@/shared/recapture";
import { errorText, type BeginResult } from "./recapture";

export type ExternalResponse =
  | { ok: true; version: string; linked: boolean; backend: string }
  | { ok: true }
  | { ok: false; error: string; detail?: string };

export interface ExternalDeps {
  version: string;
  load: () => Promise<{ backendUrl: string; token: string }>;
  save: (patch: { token?: string; backendUrl?: string }) => Promise<void>;
  originOf: (sender: chrome.runtime.MessageSender) => string | undefined;
  /** Inicia la recaptura de un watch (la lógica vive en background/recapture). */
  recapture?: (req: RecaptureRequest) => Promise<BeginResult>;
}

export function defaultExternalDeps(version: string): ExternalDeps {
  return {
    version,
    load: async () => {
      const s = await getSettings();
      return { backendUrl: s.backendUrl, token: s.token };
    },
    save: (patch) => setSettings(patch),
    originOf: (sender) => sender.origin ?? (sender.url ? new URL(sender.url).origin : undefined),
  };
}

export async function handleExternal(
  msg: unknown,
  sender: chrome.runtime.MessageSender,
  deps: ExternalDeps,
): Promise<ExternalResponse> {
  const origin = deps.originOf(sender);
  if (!isAllowedOrigin(origin)) return { ok: false, error: "forbidden", detail: origin ?? "sin origen" };
  if (!msg || typeof msg !== "object" || typeof (msg as { type?: unknown }).type !== "string") {
    return { ok: false, error: "bad_request", detail: "mensaje inválido" };
  }
  const m = msg as { type: string; token?: unknown; backend?: unknown };

  if (m.type === "ping") {
    const { backendUrl, token } = await deps.load();
    return { ok: true, version: deps.version, linked: Boolean(token), backend: backendUrl };
  }
  if (m.type === "link") {
    if (typeof m.token !== "string" || !m.token.trim()) {
      return { ok: false, error: "bad_request", detail: "falta el token" };
    }
    const patch: { token: string; backendUrl?: string } = { token: m.token.trim() };
    if (typeof m.backend === "string" && m.backend.trim()) patch.backendUrl = normalizeBackend(m.backend);
    await deps.save(patch);
    return { ok: true };
  }
  if (m.type === "recapture" && deps.recapture) {
    const parsed = parseRecaptureRequest(msg);
    if (!parsed.ok) return { ok: false, error: "bad_request", detail: parsed.detail };
    const r = await deps.recapture(parsed.value);
    return r.ok ? { ok: true } : { ok: false, error: r.error, detail: errorText(r.error, r.detail ?? "", r.detail ?? "") };
  }
  return { ok: false, error: "bad_request", detail: `tipo desconocido: ${m.type}` };
}
