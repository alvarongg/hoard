import { describe, expect, it } from "vitest";
import { applyDrafts, buildRecapturePatch, describeElement, fieldsOf, fieldStatus, isFieldId, parseRecaptureRequest, selectorOf } from "@/shared/recapture";
import { makeWatch } from "./helpers";
import type { FieldSelector } from "@/types";

const fs = (css: string, sample = ""): FieldSelector => ({ css, xpath: "", sample, attr: null });
const ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";

describe("fieldsOf", () => {
  it("siempre nombre, precio y stock; extras solo fuera de PriceCharting", () => {
    expect(fieldsOf({})).toEqual(["name", "price", "stock"]);
    expect(fieldsOf({ extra: { list_price: fs("#l") } })).toEqual(["name", "price", "stock", "extra:list_price"]);
    expect(fieldsOf({ adapter: "pricecharting", extra: { loose: fs("#l") } })).toEqual(["name", "price", "stock"]);
  });
});

describe("applyDrafts / selectorOf", () => {
  it("reemplaza solo el campo marcado y respeta los extras", () => {
    const base = { name: fs("#n"), price: fs("#p"), extra: { list: fs("#l") } };
    const next = applyDrafts(base, { price: fs("#p2"), "extra:list": fs("#l2"), stock: null });
    expect(next.price?.css).toBe("#p2");
    expect(next.name?.css).toBe("#n");
    expect(next.extra?.list.css).toBe("#l2");
    expect(next.stock).toBeUndefined();
    expect(base.price.css).toBe("#p"); // no muta
    expect(selectorOf(next, "extra:list")?.css).toBe("#l2");
  });
});

describe("fieldStatus", () => {
  it("distingue sin configurar, no lee y ok", () => {
    expect(fieldStatus(false, "")).toBe("unset");
    expect(fieldStatus(true, "")).toBe("broken");
    expect(fieldStatus(true, "$ 1")).toBe("ok");
  });
});

describe("buildRecapturePatch", () => {
  const watch = makeWatch("w1", "a.com", { selectors: { price: fs("#p"), stock_pattern: { regex: "x" } }, currency_override: "ARS" });
  const form = { drafts: {}, currency: "ARS", numberFormat: "auto" as const, stockRegex: "x" };

  it("sin cambios devuelve el aviso estándar", () => {
    expect(buildRecapturePatch(watch, form)).toEqual({ ok: false, error: "No hay cambios para guardar." });
  });
  it("manda selectores, moneda y URL solo si cambiaron", () => {
    const r = buildRecapturePatch(watch, { ...form, drafts: { stock: fs("#s", "1") }, currency: "USD", url: "https://a.com/otra" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch.currency_override).toBe("USD");
    expect(r.patch.url).toBe("https://a.com/otra");
    expect(r.patch.selectors?.stock?.css).toBe("#s");
    expect(r.patch.selectors?.price?.css).toBe("#p");
    expect(r.patch.selectors?.stock_pattern?.regex).toBe("x");
  });
  it("rechaza una regex inválida y una moneda mal formada", () => {
    expect(buildRecapturePatch(watch, { ...form, stockRegex: "(" }).ok).toBe(false);
    expect(buildRecapturePatch(watch, { ...form, currency: "DOLAR" }).ok).toBe(false);
  });
});

describe("parseRecaptureRequest", () => {
  it("acepta un UUID, url http(s) y campo válido", () => {
    expect(parseRecaptureRequest({ watchId: ID, url: "https://a.com/x?c=1", field: "price" })).toEqual({ ok: true, value: { watchId: ID, url: "https://a.com/x?c=1", field: "price" } });
    expect(parseRecaptureRequest({ watchId: ID })).toEqual({ ok: true, value: { watchId: ID } });
    expect(parseRecaptureRequest({ watchId: ID, field: "extra:list_price" }).ok).toBe(true);
  });
  it("rechaza ids, urls y campos inválidos", () => {
    for (const bad of [
      null, "x", {}, { watchId: 5 }, { watchId: "../../etc" }, { watchId: ID + "x" },
      { watchId: ID, url: "javascript:alert(1)" }, { watchId: ID, url: "file:///etc/passwd" }, { watchId: ID, url: 5 },
      { watchId: ID, url: "https://a.com/" + "a".repeat(2100) },
      { watchId: ID, field: "__proto__" }, { watchId: ID, field: "extra:" }, { watchId: ID, field: "price; drop" },
    ]) expect(parseRecaptureRequest(bad).ok, JSON.stringify(bad)).toBe(false);
  });
  it("isFieldId valida el formato", () => {
    expect(isFieldId("stock")).toBe(true);
    expect(isFieldId("otro")).toBe(false);
  });
});

describe("describeElement", () => {
  it("arma tag#id.clase WxH", () => {
    expect(describeElement("span", "price", ["a", "b", "c"], 120.4, 30.2)).toBe("span#price.a.b 120×30");
  });
});
