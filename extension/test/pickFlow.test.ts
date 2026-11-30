import { describe, expect, it } from "vitest";
import { appendLog, MAX_LOG_ENTRIES } from "@/background/readLog";
import { canSkip, capture, confirm, currentStep, initialFlow, isDone, retry, skip } from "@/content/pickFlow";
import type { FieldSelector, ReadLogEntry } from "@/types";

const fs = (css: string): FieldSelector => ({ css, xpath: "", sample: css, attr: null });

describe("pickFlow", () => {
  it("recorre nombre → precio → stock", () => {
    let f = initialFlow();
    expect(currentStep(f)).toBe("name");
    f = confirm(capture(f, fs("#n")));
    expect(currentStep(f)).toBe("price");
    f = confirm(capture(f, fs("#p")));
    expect(currentStep(f)).toBe("stock");
    f = confirm(capture(f, fs("#s")));
    expect(isDone(f)).toBe(true);
    expect(Object.keys(f.selectors)).toEqual(["name", "price", "stock"]);
  });

  it("confirm sin candidato no avanza y retry lo descarta", () => {
    let f = initialFlow();
    expect(confirm(f)).toBe(f);
    f = retry(capture(f, fs("#n")));
    expect(f.candidate).toBeNull();
  });

  it("solo el stock se puede omitir", () => {
    let f = initialFlow();
    expect(canSkip(f)).toBe(false);
    expect(skip(f)).toBe(f);
    f = confirm(capture(confirm(capture(f, fs("#n"))), fs("#p")));
    expect(canSkip(f)).toBe(true);
    f = skip(f);
    expect(isDone(f)).toBe(true);
    expect(f.selectors.stock).toBeUndefined();
  });
});

describe("appendLog", () => {
  it("agrega primero y recorta a 50", () => {
    let log: ReadLogEntry[] = [];
    for (let i = 0; i < 60; i++) log = appendLog(log, { at: String(i), domain: "a", ok: true, price: "", error: "" });
    expect(log).toHaveLength(MAX_LOG_ENTRIES);
    expect(log[0].at).toBe("59");
  });
});
