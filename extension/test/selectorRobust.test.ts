// Selectores robustos sobre la estructura real (simplificada y anonimizada) de una ficha Tiendanube.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { buildCssSelector, buildFieldSelector, checkSelector, isFragileSelector } from "@/shared/selector";

const load = (name: string): void => {
  document.documentElement.innerHTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", name), "utf8");
};

describe("selectores estables en una ficha Tiendanube", () => {
  beforeEach(() => load("tiendanube-product.html"));

  it("el stock visible se distingue del oculto sin usar posiciones", () => {
    const el = document.querySelector("#product_form .text-stock") as Element;
    const sel = buildFieldSelector(el);
    expect(isFragileSelector(sel.css)).toBe(false);
    expect(sel.fragile).toBeUndefined();
    expect(document.querySelectorAll(sel.css)).toHaveLength(1);
    expect(document.querySelector(sel.css)).toBe(el);
    expect(sel.css).toContain("#product_form");
  });

  it("el stock oculto (data-limit) también queda estable", () => {
    const el = document.querySelector("#product_form [data-limit]") as Element;
    const css = buildCssSelector(el);
    expect(isFragileSelector(css)).toBe(false);
    expect(document.querySelector(css)).toBe(el);
    expect(document.querySelectorAll(css)).toHaveLength(1);
  });

  it("el precio usa su id y el nombre sus clases (ignorando data-store con números)", () => {
    expect(buildCssSelector(document.querySelector("#price_display") as Element)).toBe("#price_display");
    const h1 = buildCssSelector(document.querySelector("h1") as Element);
    expect(h1).toBe("h1.js-product-name.h4.mb-3");
  });

  it("guarda xpath y un segundo selector como respaldo", () => {
    const sel = buildFieldSelector(document.querySelector("#product_form .text-stock") as Element);
    expect(sel.xpath).toMatch(/^\/html/);
    expect(sel.css2).toBeTruthy();
    expect(document.querySelectorAll(sel.css2 as string)).toHaveLength(1);
  });

  it("checkSelector usa el respaldo cuando cambian las clases del principal", () => {
    const el = document.querySelector("#product_form .text-stock") as HTMLElement;
    const sel = buildFieldSelector(el);
    const original = checkSelector(document, sel);
    expect(original.via).toBe("css");
    expect(original.matchesSample).toBe(true);
    el.className = "renamed";
    const after = checkSelector(document, sel);
    expect(after.via).not.toBe("css");
    expect(after.el).toBe(el);
  });

  it("marca como frágil un selector que solo puede apoyarse en posiciones", () => {
    document.body.innerHTML = '<div><p class="css-aaa111">a</p><p class="css-bbb222">b</p></div>';
    const sel = buildFieldSelector(document.querySelectorAll("p")[1]);
    expect(sel.fragile).toBe(true);
    expect(isFragileSelector(sel.css)).toBe(true);
  });

  it("detecta texto que cambia: el selector sigue apuntando pero no coincide con la muestra", () => {
    const el = document.querySelector("#price_display") as HTMLElement;
    const sel = buildFieldSelector(el);
    el.textContent = "$99.000,00";
    const check = checkSelector(document, sel);
    expect(check.el).toBe(el);
    expect(check.matchesSample).toBe(false);
    expect(check.value).toBe("$99.000,00");
  });

  it("cuenta elementos duplicados del selector principal", () => {
    const check = checkSelector(document, { css: ".text-stock", xpath: "", sample: "", attr: null });
    expect(check.count).toBeGreaterThan(1);
  });
});
