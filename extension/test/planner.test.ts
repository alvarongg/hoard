import { describe, expect, it } from "vitest";
import {
  BACKOFF_EXTRA_MS,
  CYCLE_PERIOD_MS,
  detectLoginWall,
  DOMAIN_GAP_MS,
  pickNext,
  randomPauseMs,
  recordFailure,
  recordSuccess,
  selectForCycle,
} from "@/background/planner";
import { makeWatch } from "./helpers";

describe("selectForCycle", () => {
  it("solo toma habilitados y due, con tope de 20", () => {
    const ws = [
      ...Array.from({ length: 25 }, (_, i) => makeWatch(`w${i}`)),
      makeWatch("off", "b.com", { enabled: false }),
      makeWatch("nodue", "b.com", { due: false }),
    ];
    const { run, deferred } = selectForCycle(ws, {}, 1000);
    expect(run).toHaveLength(20);
    expect(deferred).toHaveLength(5);
  });

  it("salta los watches en backoff", () => {
    const failures = { w1: { count: 3, until: 5000 } };
    expect(selectForCycle([makeWatch("w1"), makeWatch("w2")], failures, 1000).run.map((w) => w.id)).toEqual(["w2"]);
    expect(selectForCycle([makeWatch("w1")], failures, 6000).run).toHaveLength(1);
  });
});

describe("pickNext", () => {
  it("devuelve null con cola vacía", () => {
    expect(pickNext([], {}, 0)).toBeNull();
  });

  it("prefiere otro dominio libre antes de esperar 60 s en el mismo", () => {
    const q = [makeWatch("a1", "a.com"), makeWatch("b1", "b.com")];
    const next = pickNext(q, { "a.com": 1000 }, 2000);
    expect(next?.watch.id).toBe("b1");
    expect(next?.waitMs).toBe(0);
  });

  it("si todos esperan, devuelve el que antes se libera", () => {
    const q = [makeWatch("a1", "a.com"), makeWatch("b1", "b.com")];
    const next = pickNext(q, { "a.com": 1000, "b.com": 20_000 }, 30_000);
    expect(next?.watch.id).toBe("a1");
    expect(next?.waitMs).toBe(1000 + DOMAIN_GAP_MS - 30_000);
  });
});

describe("backoff", () => {
  it("bloquea tras 3 fallos hasta el próximo ciclo + 30 min", () => {
    let f = recordFailure({}, "w", 0);
    f = recordFailure(f, "w", 0);
    expect(f.w.until).toBe(0);
    f = recordFailure(f, "w", 100);
    expect(f.w).toEqual({ count: 3, until: 100 + CYCLE_PERIOD_MS + BACKOFF_EXTRA_MS });
  });

  it("immediate bloquea al primer fallo y el éxito resetea", () => {
    const f = recordFailure({}, "w", 0, { immediate: true });
    expect(f.w.count).toBe(3);
    expect(recordSuccess(f, "w")).toEqual({});
  });
});

describe("pausa aleatoria y login", () => {
  it("la pausa queda entre 5 y 15 s", () => {
    expect(randomPauseMs(0)).toBe(5000);
    expect(randomPauseMs(0.999)).toBeLessThanOrEqual(15000);
  });

  it("detecta redirección a login o campo password sin precio", () => {
    expect(detectLoginWall("https://a.com/p", "https://a.com/login?next=/p", false, false)).toBe("requiere iniciar sesión");
    expect(detectLoginWall("https://a.com/p", "https://a.com/p", true, false)).toBe("requiere iniciar sesión");
  });

  it("no marca login si el precio se encontró o la URL pedida ya era de login", () => {
    expect(detectLoginWall("https://a.com/p", "https://a.com/login", true, true)).toBeNull();
    expect(detectLoginWall("https://a.com/login", "https://a.com/login", false, false)).toBeNull();
  });
});
