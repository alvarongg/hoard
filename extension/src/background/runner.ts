// Ciclo de revisión con dependencias inyectadas (testeable sin Chrome).
import type { ApiResult, ObservationBody, PageReading, ReadLogEntry, Watch } from "@/types";
import {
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
  processed: number;
  ok: number;
  failed: number;
  deferred: number;
}

export const PRICE_NOT_FOUND = "selector de precio no encontrado";
export const LOGIN_REQUIRED = "requiere iniciar sesión";

/** Convierte la lectura en el cuerpo de la observación (la extensión no interpreta precios). */
export function toObservation(watch: Watch, r: PageReading): ObservationBody {
  const wall = detectLoginWall(watch.url, r.finalUrl, r.hasPassword, r.priceFound);
  if (wall) return { ok: false, error: LOGIN_REQUIRED };
  if (!r.priceFound) return { ok: false, error: PRICE_NOT_FOUND };
  const body: ObservationBody = { ok: true, name_text: r.nameText, price_text: r.priceText };
  if (r.stockText) body.stock_text = r.stockText;
  return body;
}

function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

export async function runCycle(deps: RunnerDeps): Promise<CycleSummary> {
  const summary: CycleSummary = { processed: 0, ok: 0, failed: 0, deferred: 0 };
  if (await deps.isPaused()) return { ...summary, skipped: "paused" };
  const listed = await deps.client.watches();
  if (!listed.ok) return { ...summary, skipped: "api_error" };

  const state = await deps.loadState();
  const { run, deferred } = selectForCycle(listed.data, state.failures, deps.now());
  summary.deferred = deferred.length;
  const queue = [...run];

  while (queue.length) {
    const next = pickNext(queue, state.lastByDomain, deps.now());
    if (!next) break;
    if (next.waitMs > 0) await deps.sleep(next.waitMs);
    queue.splice(queue.indexOf(next.watch), 1);
    await processOne(deps, state, next.watch, summary);
    await deps.saveState(state);
    if (queue.length) await deps.sleep(randomPauseMs(deps.random()));
  }
  return summary;
}

async function processOne(deps: RunnerDeps, state: RunnerState, watch: Watch, summary: CycleSummary): Promise<void> {
  let body: ObservationBody;
  try {
    body = toObservation(watch, await deps.readPage(watch));
  } catch (e) {
    body = { ok: false, error: errorText(e) };
  }
  state.lastByDomain[watch.domain] = deps.now();
  summary.processed++;
  if (body.ok) {
    summary.ok++;
    state.failures = recordSuccess(state.failures, watch.id);
  } else {
    summary.failed++;
    state.failures = recordFailure(state.failures, watch.id, deps.now(), { immediate: body.error === LOGIN_REQUIRED });
  }
  await deps.client.observation(watch.id, body);
  await deps.log({
    at: new Date(deps.now()).toISOString(),
    domain: watch.domain,
    ok: body.ok,
    price: body.price_text ?? "",
    error: body.error ?? "",
  });
}
