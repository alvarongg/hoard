import { describe, expect, it } from "vitest";
import { checkOne, runCycle, type RunnerDeps, type RunnerState } from "@/background/runner";
import { buildScopedCss } from "@/shared/selector";
import type { ObservationBody, PageReading, Watch } from "@/types";
import { makeWatch } from "./helpers";

const blocked: PageReading = { nameText: "", priceText: "", stockText: "", priceFound: false, hasPassword: false, finalUrl: "https://a.com/x", challenge: true };
const good: PageReading = { nameText: "n", priceText: "$ 1", stockText: "", priceFound: true, hasPassword: false, finalUrl: "https://a.com/x" };

function build(watches: Watch[], read: (w: Watch) => Promise<PageReading>, observation?: RunnerDeps["client"]["observation"]) {
  let clock = 1_000_000;
  const posted: { id: string; body: ObservationBody }[] = [];
  const state: RunnerState = { failures: {}, lastByDomain: {} };
  const deps: RunnerDeps = {
    client: {
      watches: async () => ({ ok: true, data: watches }),
      observation: observation ?? (async (id, body) => (posted.push({ id, body }), { ok: true, data: {} })),
    },
    readPage: read,
    sleep: async (ms) => void (clock += ms),
    random: () => 0,
    now: () => clock,
    loadState: async () => state,
    saveState: async () => undefined,
    isPaused: async () => false,
    log: async () => undefined,
  };
  return { deps, posted, state, logs: [] as unknown[] };
}

describe("desafío anti-bot", () => {
  it("frena todo el dominio por 3 h tras el primer desafío", async () => {
    const ws = [makeWatch("w1", "a.com"), makeWatch("w2", "a.com"), makeWatch("w3", "b.com")];
    const { deps, posted, state } = build(ws, async (w) => (w.domain === "a.com" ? blocked : good));
    const s = await runCycle(deps);
    expect(posted.filter((p) => p.body.error === "requiere verificación del navegador")).toHaveLength(1);
    expect(s).toMatchObject({ processed: 2, ok: 1, failed: 1, deferred: 1 });
    expect(state.domainUntil?.["a.com"]).toBeGreaterThan(1_000_000 + 2 * 60 * 60_000);
    expect(state.failures.w1.until).toBeGreaterThan(1_000_000 + 2 * 60 * 60_000);
  });
});

describe("checkOne", () => {
  it("revisa un watch aunque no esté vencido", async () => {
    const { deps, posted } = build([makeWatch("w1", "a.com", { due: false })], async () => good);
    expect(await checkOne(deps, "w1")).toEqual({ ok: true, price: "$ 1" });
    expect(posted).toHaveLength(1);
  });
  it("devuelve el error si el watch no existe", async () => {
    const { deps } = build([], async () => good);
    expect(await checkOne(deps, "nope")).toMatchObject({ ok: false });
  });
  it("registra en el log cuando el backend rechaza la observación", async () => {
    const entries: string[] = [];
    const { deps } = build([makeWatch("w1")], async () => good, async () => ({ ok: false, error: "server" }));
    deps.log = async (e) => void entries.push(e.error);
    await runCycle(deps);
    expect(entries[0]).toContain("no se pudo informar al backend");
  });
});

describe("selector acotado", () => {
  it("antepone el contenedor estable cuando sigue siendo único", () => {
    document.body.innerHTML = '<main><div id="buybox"><div><span class="price-now">5</span></div></div></main><section><span class="other">9</span></section>';
    const el = document.querySelector(".price-now")!;
    const css = buildScopedCss(el);
    expect(document.querySelectorAll(css)).toHaveLength(1);
    expect(document.querySelector(css)).toBe(el);
  });
});
