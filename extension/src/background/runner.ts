// Ciclo de revisión con dependencias inyectadas (testeable sin Chrome).
import { buildStockText } from "@/shared/stockText";
import type { ApiResult, ObservationBody, PageReading, ReadLogEntry, StockParts, Watch } from "@/types";
import {
  CHALLENGE_BACKOFF_MS,
  detectLoginWall,
  type FailureMap,
  pickNext,
  randomPauseMs,
  recordFailure,
  recordSuccess,
  selectForCycle,
} from "./planner";

export interface RunnerState {
  failures: FailureMap;
  lastByDomain: Record<string, number>;
  /** Dominios en espera por un desafío anti-bot (ms epoch). */
  domainUntil?: Record<string, number>;
}

export interface RunnerDeps {
  client: {
    watches(): Promise<ApiResult<Watch[]>>;
    observation(id: string, body: ObservationBody): Promise<ApiResult<unknown>>;
  };
  /** Abre la URL, lee los campos y cierra la pestaña. Lanza si no puede leer. */
  readPage(watch: Watch): Promise<PageReading>;
  sleep(ms: number): Promise<void>;
  random(): number;
  now(): number;
  loadState(): Promise<RunnerState>;
  saveState(state: RunnerState): Promise<void>;
  isPaused(): Promise<boolean>;
  log(entry: ReadLogEntry): Promise<void>;
}

export interface CycleSummary {
  skipped?: "paused" | "api_error";
  /** Motivo cuando el ciclo no pudo empezar (sin token, red, 401...). */
  error?: string;
  /** Watches en espera por fallos repetidos o desafío anti-bot. */
  blocked?: number;
  processed: number;
  ok: number;
  failed: number;
  deferred: number;
}

export const PRICE_NOT_FOUND = "selector de precio no encontrado";
export const LOGIN_REQUIRED = "requiere iniciar sesión";
export const CHALLENGE = "requiere verificación del navegador";
export const NO_PERMISSION = "sin permiso para";

/** Convierte la lectura en el cuerpo de la observación (la extensión no interpreta precios). */
export function toObservation(watch: Watch, r: PageReading): ObservationBody {
  if (r.challenge && !r.priceFound) return { ok: false, error: CHALLENGE };
  const wall = detectLoginWall(watch.url, r.finalUrl, r.hasPassword, r.priceFound);
  if (wall) return { ok: false, error: LOGIN_REQUIRED };
  if (!r.priceFound) {
    // Una página agotada suele no mostrar precio: el stock se informa igual.
    const soldOut = buildStockText(stockPartsOf(r, true));
    return soldOut ? { ok: false, error: PRICE_NOT_FOUND, stock_text: soldOut } : { ok: false, error: PRICE_NOT_FOUND };
  }

  // Datos estructurados primero; si la página ofrece varios precios distintos
  // (variantes) no se pueden asociar a la variante vigilada y manda el elemento marcado.
  const st = r.structured && !r.structured.ambiguous && watch.selectors.adapter !== "pricecharting" ? r.structured : null;
  const structuredText = st?.price ? `${st.currency ? `${st.currency} ` : ""}${st.price}` : "";
  const body: ObservationBody = { ok: true, name_text: r.nameText };
  const priceText = (structuredText || r.priceText).slice(0, 200);
  if (priceText) body.price_text = priceText;
  if (structuredText) body.structured_price_text = structuredText.slice(0, 200);
  if (r.priceText) body.picked_price_text = r.priceText.slice(0, 200);

  const stock = buildStockText(stockPartsOf(r, Boolean(st)), { useLd: Boolean(st) });
  if (stock) body.stock_text = stock;
  if (r.extraTexts && Object.keys(r.extraTexts).length) body.extra_texts = r.extraTexts;
  if (r.resolvedUrl) body.resolved_url = r.resolvedUrl;
  return body;
}

/** Señales de stock de la lectura (compatibles con lecturas sin `stockParts`). */
function stockPartsOf(r: PageReading, useStructured: boolean): StockParts {
  const parts: StockParts = { ...(r.stockParts ?? {}) };
  if (!r.stockParts) {
    parts.sel = r.stockText;
    parts.ld = r.structured?.availability ?? "";
    parts.dom = r.stockHint === "out" ? "Out of stock" : r.stockHint === "in" ? "In stock" : "";
  }
  if (!useStructured) {
    parts.ld = "";
    parts.inv = "";
  }
  return parts;
}

function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

export async function runCycle(deps: RunnerDeps): Promise<CycleSummary> {
  const summary: CycleSummary = { processed: 0, ok: 0, failed: 0, deferred: 0 };
  if (await deps.isPaused()) return { ...summary, skipped: "paused" };
  const listed = await deps.client.watches();
  if (!listed.ok) {
    const error = `${listed.error}${listed.status ? ` (${listed.status})` : ""}${listed.detail ? `: ${listed.detail}` : ""}`.slice(0, 300);
    await deps.log({ at: new Date(deps.now()).toISOString(), domain: "(ciclo)", ok: false, price: "", error: `no se pudo leer la lista de watches: ${error}` });
    return { ...summary, skipped: "api_error", error };
  }

  const state = await deps.loadState();
  const { run, deferred } = selectForCycle(listed.data, state.failures, deps.now());
  summary.deferred = deferred.length;
  summary.blocked = listed.data.filter((w) => w.enabled && w.due && (state.failures[w.id]?.until ?? 0) > deps.now()).length;
  const queue = [...run];

  while (queue.length) {
    const next = pickNext(queue, state.lastByDomain, deps.now());
    if (!next) break;
    if (next.waitMs > 0) await deps.sleep(next.waitMs);
    queue.splice(queue.indexOf(next.watch), 1);
    if ((state.domainUntil?.[next.watch.domain] ?? 0) > deps.now()) {
      summary.deferred++;
      continue;
    }
    await processOne(deps, state, next.watch, summary);
    await deps.saveState(state);
    if (queue.length) await deps.sleep(randomPauseMs(deps.random()));
  }
  return summary;
}

async function processOne(deps: RunnerDeps, state: RunnerState, watch: Watch, summary: CycleSummary): Promise<ObservationBody> {
  let body: ObservationBody;
  try {
    body = toObservation(watch, await deps.readPage(watch));
  } catch (e) {
    body = { ok: false, error: errorText(e) };
  }
  state.lastByDomain[watch.domain] = deps.now();
  summary.processed++;
  if (body.error === CHALLENGE) {
    state.domainUntil = { ...(state.domainUntil ?? {}), [watch.domain]: deps.now() + CHALLENGE_BACKOFF_MS };
  }
  if (body.ok) {
    summary.ok++;
    state.failures = recordSuccess(state.failures, watch.id);
  } else {
    summary.failed++;
    // Sin permiso no cuenta como fallo: se arregla en el popup y no debe bloquear el watch.
    if (!body.error?.startsWith(NO_PERMISSION)) state.failures = recordFailure(state.failures, watch.id, deps.now(), {
      immediate: body.error === LOGIN_REQUIRED || body.error === CHALLENGE,
      ...(body.error === CHALLENGE ? { backoffMs: CHALLENGE_BACKOFF_MS } : {}),
    });
  }
  const sent = await deps.client.observation(watch.id, body);
  await deps.log({
    at: new Date(deps.now()).toISOString(),
    domain: watch.domain,
    ok: body.ok,
    price: body.price_text ?? "",
    error: body.error ?? (sent.ok ? "" : `no se pudo informar al backend (${sent.error})`),
  });
  return body;
}

/** "Revisar ahora" de un solo watch: ignora `due`, backoff y pausa. */
export async function checkOne(deps: RunnerDeps, watchId: string): Promise<{ ok: boolean; error?: string; price?: string }> {
  const listed = await deps.client.watches();
  if (!listed.ok) return { ok: false, error: `backend: ${listed.error}` };
  const watch = listed.data.find((w) => w.id === watchId);
  if (!watch) return { ok: false, error: "watch no encontrado" };
  const state = await deps.loadState();
  const summary: CycleSummary = { processed: 0, ok: 0, failed: 0, deferred: 0 };
  const body = await processOne(deps, state, watch, summary);
  await deps.saveState(state);
  return body.ok ? { ok: true, price: body.price_text } : { ok: false, error: body.error };
}
