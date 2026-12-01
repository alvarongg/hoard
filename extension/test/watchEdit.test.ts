import { describe, expect, it, vi } from "vitest";
import { HoardClient } from "@/background/client";
import { testRead } from "@/background/testRead";
import { capture, confirm, canSkip, currentStep, initialFlow, isDone } from "@/content/pickFlow";
import { buildPatch, regexProblem, withPickedField, type EditForm } from "@/shared/watchEdit";
import type { ApiResult, FieldSelector, PageReading, PreviewResponse } from "@/types";
import { makeWatch } from "./helpers";

const fs = (css: string): FieldSelector => ({ css, xpath: "", sample: css, attr: null });
const form = (over: Partial<EditForm> = {}): EditForm => ({
  url: "https://a.com/w1",
  label: "",
  interval: 360,
  currency: "",
  numberFormat: "auto",
  stockRegex: "",
  ...over,
});

describe("buildPatch", () => {
  const w = makeWatch("w1");
  it("sin cambios no hay nada que guardar", () => {
    expect(buildPatch(w, form())).toEqual({ ok: false, error: "No hay cambios para guardar." });
  });
  it("manda solo lo que cambió", () => {
    const r = buildPatch(w, form({ url: "https://a.com/other", interval: 60, currency: "eur", numberFormat: "eu" }));
    expect(r).toEqual({ ok: true, patch: { url: "https://a.com/other", interval_minutes: 60, currency_override: "EUR", number_format: "eu" } });
  });
  it("permite volver a moneda automática", () => {
    const watch = makeWatch("w1", "a.com", { currency_override: "USD" });
    expect(buildPatch(watch, form({ currency: "" }))).toEqual({ ok: true, patch: { currency_override: "" } });
  });
  it.each([
    [{ url: "ftp://x" }, "http(s)"],
    [{ interval: 5 }, "mínimo"],
    [{ currency: "dollars" }, "3 letras"],
    [{ stockRegex: "(oops" }, "Regex inválida"],
    [{ selectorsJson: "{no" }, "JSON inválido"],
    [{ selectorsJson: "[1]" }, "JSON inválido"],
  ])("rechaza %j", (over, text) => {
    const r = buildPatch(w, form(over));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(text);
  });
  it("guarda la regex de stock dentro de los selectores y la quita al vaciarla", () => {
    const set = buildPatch(w, form({ stockRegex: "Restan (?<qty>\\d+)" }));
    expect(set).toMatchObject({ ok: true, patch: { selectors: { price: w.selectors.price, stock_pattern: { regex: "Restan (?<qty>\\d+)" } } } });
    const withRegex = makeWatch("w1", "a.com", { selectors: { price: fs("#p"), stock_pattern: { regex: "x" } } });
    const cleared = buildPatch(withRegex, form({ stockRegex: "" }));
    expect(cleared).toMatchObject({ ok: true });
    if (cleared.ok) expect(cleared.patch.selectors?.stock_pattern).toBeUndefined();
  });
  it("acepta selectores editados a mano", () => {
    const json = JSON.stringify({ price: fs(".new") });
    expect(buildPatch(w, form({ selectorsJson: json }))).toMatchObject({ ok: true, patch: { selectors: { price: { css: ".new" } } } });
  });
  it("regexProblem valida largo y sintaxis", () => {
    expect(regexProblem("")).toBe("");
    expect(regexProblem("a".repeat(201))).toContain("200");
  });
  it("withPickedField reemplaza un solo campo", () => {
    expect(withPickedField({ price: fs("#p"), name: fs("h1") }, "price", fs(".x"))).toEqual({ price: fs(".x"), name: fs("h1") });
  });
});

describe("pickFlow de un solo campo", () => {
  it("termina tras elegir ese campo y no se puede omitir", () => {
    let f = initialFlow("stock");
    expect(currentStep(f)).toBe("stock");
    expect(canSkip(f)).toBe(false);
    f = confirm(capture(f, fs("#s")));
    expect(isDone(f)).toBe(true);
    expect(f.selectors).toEqual({ stock: fs("#s") });
  });
});

describe("HoardClient edición", () => {
  const make = (status = 200) => {
    const fetchFn = vi.fn(async () => new Response("{}", { status }));
    const client = new HoardClient({ fetchFn: fetchFn as unknown as typeof fetch, loadSettings: async () => ({ backendUrl: "http://x/", token: "t" }) });
    return { client, fetchFn };
  };
  it("updateWatch usa PUT bajo /extension/", async () => {
    const { client, fetchFn } = make();
    await client.updateWatch("w 1", { interval_minutes: 60 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://x/api/extension/watches/w%201");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe('{"interval_minutes":60}');
  });
  it("preview usa POST /extension/preview", async () => {
    const { client, fetchFn } = make();
    await client.preview({ price_text: "$ 1" });
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe("http://x/api/extension/preview");
  });
});

describe("testRead (probar en la página)", () => {
  const reading: PageReading = { nameText: "Zelda", priceText: "$ 1.299,90", stockText: "", priceFound: true, hasPassword: false, finalUrl: "https://a.com/w1", stockParts: { text: ["Only 2 left"] } };
  const preview: PreviewResponse = { price: 1299.9, currency: "ARS", currency_source: "hint", detected_currency: null, stock: { status: "low", quantity: 2, source: "text", reason: "only 2 left" } };
  const ok = (data: PreviewResponse): ApiResult<PreviewResponse> => ({ ok: true, data });

  it("devuelve lo leído y cómo lo interpreta la app", async () => {
    const send = vi.fn(async () => ok(preview));
    const w = makeWatch("w1", "a.com", { currency_override: "ARS", number_format: "eu" });
    const r = await testRead({ readTab: async () => reading, preview: send }, w);
    expect(r).toMatchObject({ ok: true, priceText: "$ 1.299,90", stockText: "text=Only 2 left", preview });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ price_text: "$ 1.299,90", stock_text: "text=Only 2 left", currency_override: "ARS", number_format: "eu" }));
  });
  it("informa que no encontró el precio pero muestra el stock", async () => {
    const r = await testRead({ readTab: async () => ({ ...reading, priceText: "", priceFound: false }), preview: async () => ok(preview) }, makeWatch("w1"));
    expect(r).toMatchObject({ ok: true, error: "selector de precio no encontrado", stockText: "text=Only 2 left" });
  });
  it("sin pestaña abierta devuelve el motivo", async () => {
    const r = await testRead({ readTab: async () => { throw new Error("abrí la página"); }, preview: async () => ok(preview) }, makeWatch("w1"));
    expect(r).toMatchObject({ ok: false, error: "abrí la página" });
  });
  it("si el backend falla igual devuelve lo leído", async () => {
    const r = await testRead({ readTab: async () => reading, preview: async () => ({ ok: false, error: "network" }) }, makeWatch("w1"));
    expect(r.ok).toBe(false);
    expect(r.priceText).toBe("$ 1.299,90");
  });
});
