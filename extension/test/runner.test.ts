import { describe, expect, it, vi } from "vitest";
import { runCycle, toObservation, type RunnerDeps, type RunnerState } from "@/background/runner";
import type { ObservationBody, PageReading, ReadLogEntry, Watch } from "@/types";
import { makeWatch } from "./helpers";

const reading = (over: Partial<PageReading> = {}): PageReading => ({
  nameText: "Zelda",
  priceText: "$ 10",
  stockText: "",
  priceFound: true,
  hasPassword: false,
  finalUrl: "https://a.com/w1",
  ...over,
});

function setup(watches: Watch[], read: (w: Watch) => Promise<PageReading>, over: Partial<RunnerDeps> = {}) {
  let clock = 1_000_000;
  const posted: { id: string; body: ObservationBody }[] = [];
  const logs: ReadLogEntry[] = [];
  const sleeps: number[] = [];
  const state: RunnerState = { failures: {}, lastByDomain: {} };
  const deps: RunnerDeps = {
    client: {
      watches: async () => ({ ok: true, data: watches }),
      observation: async (id, body) => {
        posted.push({ id, body });
        return { ok: true, data: {} };
      },
    },
    readPage: read,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    random: () => 0,
    now: () => clock,
    loadState: async () => state,
    saveState: async () => undefined,
    isPaused: async () => false,
    log: async (e) => void logs.push(e),
    ...over,
  };
  return { deps, posted, logs, sleeps, state };
}

describe("toObservation", () => {
  const w = makeWatch("w1");
  it("ok con textos crudos y sin interpretar", () => {
    expect(toObservation(w, reading({ stockText: "Agotado" }))).toEqual({ ok: true, name_text: "Zelda", price_text: "$ 10", picked_price_text: "$ 10", stock_text: "sel=Agotado" });
  });
  it("precio no encontrado", () => {
    expect(toObservation(w, reading({ priceFound: false, priceText: "" }))).toEqual({ ok: false, error: "selector de precio no encontrado" });
  });
  it("requiere iniciar sesión", () => {
    expect(toObservation(w, reading({ priceFound: false, hasPassword: true }))).toEqual({ ok: false, error: "requiere iniciar sesión" });
  });
});

describe("runCycle", () => {
  it("no hace nada en pausa", async () => {
    const { deps, posted } = setup([makeWatch("w1")], async () => reading(), { isPaused: async () => true });
    expect(await runCycle(deps)).toMatchObject({ skipped: "paused" });
    expect(posted).toHaveLength(0);
  });

  it("procesa de a uno, publica observaciones y deja log", async () => {
    const { deps, posted, logs, sleeps } = setup([makeWatch("w1", "a.com"), makeWatch("w2", "b.com")], async () => reading());
    const s = await runCycle(deps);
    expect(s).toMatchObject({ processed: 2, ok: 2, failed: 0 });
    expect(posted.map((p) => p.id)).toEqual(["w1", "w2"]);
    expect(sleeps).toEqual([5000]);
    expect(logs[0]).toMatchObject({ domain: "a.com", ok: true, price: "$ 10" });
  });

  it("espera 60 s entre dos URLs del mismo dominio", async () => {
    const { deps, sleeps } = setup([makeWatch("w1", "a.com"), makeWatch("w2", "a.com")], async () => reading());
    await runCycle(deps);
    expect(sleeps[0]).toBe(5000);
    expect(sleeps[1]).toBe(55_000);
  });

  it("reporta error de lectura sin cortar el ciclo y aplica backoff a los 3 fallos", async () => {
    const read = vi.fn().mockRejectedValue(new Error("boom"));
    const { deps, posted, state } = setup([makeWatch("w1")], read);
    for (let i = 0; i < 3; i++) await runCycle(deps);
    expect(posted.map((p) => p.body.error)).toEqual(["boom", "boom", "boom"]);
    expect(state.failures.w1.count).toBe(3);
    await runCycle(deps);
    expect(posted).toHaveLength(3);
  });

  it("login bloquea el watch de inmediato", async () => {
    const { deps, state } = setup([makeWatch("w1")], async () => reading({ priceFound: false, hasPassword: true }));
    await runCycle(deps);
    expect(state.failures.w1.until).toBeGreaterThan(0);
  });

  it("deja pendientes los que pasan del tope de 20", async () => {
    const ws = Array.from({ length: 22 }, (_, i) => makeWatch(`w${i}`, `d${i}.com`));
    const { deps } = setup(ws, async () => reading());
    expect(await runCycle(deps)).toMatchObject({ processed: 20, deferred: 2 });
  });

  it("devuelve api_error si el backend falla", async () => {
    const { deps } = setup([], async () => reading(), {
      client: { watches: async () => ({ ok: false, error: "unauthorized" }), observation: async () => ({ ok: true, data: {} }) },
    });
    expect(await runCycle(deps)).toMatchObject({ skipped: "api_error" });
  });
});

describe("visibilidad del ciclo", () => {
  it("si falla la lista de watches registra el motivo en el log y lo devuelve", async () => {
    const { deps, logs } = setup([], async () => reading(), {
      client: { watches: async () => ({ ok: false, error: "unauthorized", status: 401, detail: "bad" }), observation: async () => ({ ok: true, data: {} }) },
    });
    const summary = await runCycle(deps);
    expect(summary.skipped).toBe("api_error");
    expect(summary.error).toContain("unauthorized (401)");
    expect(logs[0]).toMatchObject({ domain: "(ciclo)", ok: false });
  });

  it("sin permiso del sitio informa el error al backend pero no bloquea el watch", async () => {
    const w = makeWatch("w1");
    const { deps, posted, state } = setup([w], async () => {
      throw new Error("sin permiso para https://a.com/*");
    });
    const summary = await runCycle(deps);
    expect(summary.failed).toBe(1);
    expect(posted[0]?.body.error).toContain("sin permiso para");
    expect(state.failures[w.id]).toBeUndefined();
  });

  it("cuenta los watches bloqueados por fallos repetidos", async () => {
    const w = makeWatch("w1");
    const { deps, state } = setup([w], async () => reading());
    state.failures = { w1: { count: 3, until: 9_999_999_999 } };
    const summary = await runCycle(deps);
    expect(summary.blocked).toBe(1);
    expect(summary.processed).toBe(0);
  });
});
