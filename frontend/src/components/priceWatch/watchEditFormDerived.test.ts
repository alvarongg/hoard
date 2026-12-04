import { describe, expect, it } from "vitest";
import { buildPatch, formFromWatch } from "./watchEditForm";
import type { PriceWatch } from "../../types/priceWatch";

const watch = {
  id: "w1", url: "https://shop.example/p", intervalMinutes: 360, currencyOverride: null, numberFormat: "auto", label: null,
  selectors: {
    price: { css: "#price_display", xpath: "/html/body/span", sample: "$ 1", css2: "#a > span", fragile: false },
    stock: { css: "#f > div:nth-of-type(2)", xpath: "", sample: "x", css2: "#f > div", fragile: true },
  },
} as unknown as PriceWatch;

describe("buildPatch with extension-derived selector data", () => {
  it("keeps css2/fragile of fields the user did not touch", () => {
    const form = { ...formFromWatch(watch), label: "Tienda" };
    const r = buildPatch(watch, form);
    expect(r.ok && r.patch.selectors).toBeUndefined();
  });

  it("drops the fallback and the fragility flag of a selector edited by hand", () => {
    const form = formFromWatch(watch);
    form.fields.stock.css = "#product_form .text-stock:not([data-limit])";
    const r = buildPatch(watch, form);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const selectors = r.patch.selectors as unknown as Record<string, Record<string, unknown>>;
    const stock = selectors.stock as Record<string, unknown>;
    expect(stock.css).toBe("#product_form .text-stock:not([data-limit])");
    expect(stock.css2).toBeUndefined();
    expect(stock.fragile).toBeUndefined();
    expect((selectors.price as Record<string, unknown>).css2).toBe("#a > span");
  });
});
