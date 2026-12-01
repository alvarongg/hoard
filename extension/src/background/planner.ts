// Planificador del ciclo (lógica pura): tope por ciclo, 1 URL por dominio cada
// 60 s y backoff tras fallos repetidos.
import type { Watch } from "@/types";

export const MAX_URLS_PER_CYCLE = 20;
export const DOMAIN_GAP_MS = 60_000;
export const MAX_CONSECUTIVE_FAILURES = 3;
export const CYCLE_PERIOD_MS = 15 * 60_000;
export const BACKOFF_EXTRA_MS = 30 * 60_000;
/** Espera tras un desafío anti-bot (nunca se intenta resolver): 3 h. */
export const CHALLENGE_BACKOFF_MS = 3 * 60 * 60_000;
export const PAUSE_MIN_MS = 5_000;
export const PAUSE_MAX_MS = 15_000;

export interface FailureState {
  count: number;
  /** No reintentar antes de este instante (ms epoch). */
  until: number;
}
export type FailureMap = Record<string, FailureState>;

/** Watches a procesar en este ciclo: habilitados, vencidos, sin backoff, hasta el tope. */
export function selectForCycle(
  watches: Watch[],
  failures: FailureMap,
  now: number,
  max = MAX_URLS_PER_CYCLE,
): { run: Watch[]; deferred: Watch[] } {
  const eligible = watches.filter((w) => w.enabled && w.due && (failures[w.id]?.until ?? 0) <= now);
  return { run: eligible.slice(0, max), deferred: eligible.slice(max) };
}

/**
 * Siguiente watch a procesar: el primero cuyo dominio esté libre. Si todos
 * están en espera, devuelve el que antes se libera con `waitMs` > 0.
 */
export function pickNext(
  queue: Watch[],
  lastByDomain: Record<string, number>,
  now: number,
  gapMs = DOMAIN_GAP_MS,
): { watch: Watch; waitMs: number } | null {
  if (!queue.length) return null;
  let best: { watch: Watch; waitMs: number } | null = null;
  for (const w of queue) {
    const waitMs = Math.max(0, (lastByDomain[w.domain] ?? -Infinity) + gapMs - now);
    if (waitMs === 0) return { watch: w, waitMs: 0 };
    if (!best || waitMs < best.waitMs) best = { watch: w, waitMs };
  }
  return best;
}

/** Registra un fallo. Al llegar al límite, bloquea hasta el próximo ciclo + 30 min. */
export function recordFailure(
  failures: FailureMap,
  id: string,
  now: number,
  opts: { immediate?: boolean; backoffMs?: number } = {},
): FailureMap {
  const count = opts.immediate ? MAX_CONSECUTIVE_FAILURES : (failures[id]?.count ?? 0) + 1;
  const blocked = count >= MAX_CONSECUTIVE_FAILURES;
  const wait = opts.backoffMs ?? CYCLE_PERIOD_MS + BACKOFF_EXTRA_MS;
  return { ...failures, [id]: { count, until: blocked ? now + wait : 0 } };
}

export function recordSuccess(failures: FailureMap, id: string): FailureMap {
  const rest = { ...failures };
  delete rest[id];
  return rest;
}

/** Pausa aleatoria entre sitios (5–15 s). `rand` ∈ [0,1). */
export function randomPauseMs(rand: number): number {
  return Math.round(PAUSE_MIN_MS + rand * (PAUSE_MAX_MS - PAUSE_MIN_MS));
}

const LOGIN_URL = /login|signin|sign-in|sign_in|captcha|\/ap\/signin|accounts?\./i;

/** Heurística de página de login/captcha. null si no aplica. */
export function detectLoginWall(requestedUrl: string, finalUrl: string, hasPassword: boolean, priceFound: boolean): string | null {
  if (priceFound) return null;
  const redirected = finalUrl !== requestedUrl && LOGIN_URL.test(finalUrl) && !LOGIN_URL.test(requestedUrl);
  return redirected || hasPassword ? "requiere iniciar sesión" : null;
}
