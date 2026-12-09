import { beforeEach, describe, expect, it } from "vitest";
import { toObservation } from "@/background/runner";
import { extractInPage } from "@/shared/extract";
import { buildStockText, STOCK_TEXT_MAX } from "@/shared/stockText";
import type { PageReading, Selectors } from "@/types";
import { makeWatch } from "./helpers";

const PRICE: Selectors = { price: { css: "#p", xpath: "", sample: "", attr: null } };

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const page = (body: string, head = ""): void => {
  document.head.innerHTML = head;
  document.body.innerHTML = `<main><h1>Zelda</h1><b id="p">$ 10</b>${body}</main>`;
};

describe("buildStockText", () => {
  it("etiqueta cada señal con su origen", () => {
    expect(buildStockText({ sel: "Quedan 2", ld: "In stock", inv: "7", text: ["Only 2 left"] })).toBe(
      "sel=Quedan 2 | ld=In stock | inv=7 | text=Only 2 left",
    );
  });
  it("usa el botón de compra solo si no hay otra señal", () => {
    expect(buildStockText({ dom: "Out of stock" })).toBe("dom=Out of stock");
    expect(buildStockText({ ld: "In stock", dom: "Out of stock" })).toBe("ld=In stock");
  });
  it("omite el JSON-LD cuando es ambiguo y respeta el máximo", () => {
    expect(buildStockText({ ld: "In stock", sel: "x" }, { useLd: false })).toBe("sel=x");
    expect(buildStockText({ text: ["a".repeat(500), "b".repeat(500)], sel: "s".repeat(500) }).length).toBeLessThanOrEqual(STOCK_TEXT_MAX);
  });
  it("devuelve vacío sin señales", () => {
    expect(buildStockText(undefined)).toBe("");
    expect(buildStockText({ text: [], sel: "  " })).toBe("");
  });
});

describe("extractInPage: señales de stock", () => {
  it.each([
    ["Only 2 left in stock - order soon", "en"],
    ["¡Última unidad!", "es"],
    ["Solo quedan 3 unidades", "es"],
    ["Dernier exemplaire", "fr"],
    ["Nur noch 2 auf Lager", "de"],
    ["Ultima disponibile", "it"],
    ["残り1点", "ja"],
    ["Agotado", "es"],
  ])("encuentra la frase de texto %s (%s)", async (phrase) => {
    page(`<p class="note">${phrase}</p>`);
    const r = await extractInPage(PRICE, 0, 300);
    expect(r.stockParts?.text).toContain(phrase);
  });

  it("ignora frases de stock en productos relacionados y en el pie", async () => {
    page('<div class="related-products"><p>Sold out</p></div><footer><p>Out of stock items</p></footer>');
    const r = await extractInPage(PRICE, 0, 300);
    expect(r.stockParts?.text).toEqual([]);
  });

  it("no toma como stock texto que no lo menciona", async () => {
    page("<p>Envío gratis en compras superiores a $50</p>");
    expect((await extractInPage(PRICE, 0, 300)).stockParts?.text).toEqual([]);
  });

  it("lee inventoryLevel y disponibilidad de JSON-LD", async () => {
    page(
      "",
      `<script type="application/ld+json">${JSON.stringify({
        "@type": "Product",
        name: "Zelda",
        offers: { "@type": "Offer", price: "10.00", priceCurrency: "USD", availability: "https://schema.org/InStock", inventoryLevel: { "@type": "QuantitativeValue", value: 4 } },
      })}</script>`,
    );
    const r = await extractInPage(PRICE, 0, 300);
    expect(r.structured?.inventory).toBe("4");
    expect(r.stockParts).toMatchObject({ ld: "In stock", inv: "4" });
  });

  it("lee meta og:availability y atributos data-stock", async () => {
    page('<div data-stock="3"></div>', '<meta property="og:availability" content="out of stock">');
    const r = await extractInPage(PRICE, 0, 300);
    expect(r.stockParts).toMatchObject({ meta: "out of stock", attr: "3" });
  });

  it("usa la regex propia del watch para elegir la frase", async () => {
    page("<p>Restan 2 pzs. Compra ya</p>");
    const none = await extractInPage(PRICE, 0, 300);
    expect(none.stockParts?.text).toEqual([]);
    const custom = await extractInPage(PRICE, 0, 300, { stockRegex: "Restan \\d+ pzs" });
    expect(custom.stockParts?.text).toEqual(["Restan 2 pzs. Compra ya"]);
  });

  it("lee el elemento de stock marcado (sel)", async () => {
    page('<span id="s">Quedan 2</span>');
    const r = await extractInPage({ ...PRICE, stock: { css: "#s", xpath: "", sample: "", attr: null } }, 0, 300);
    expect(r.stockParts?.sel).toBe("Quedan 2");
  });
});

describe("toObservation: stock", () => {
  const base: PageReading = { nameText: "Zelda", priceText: "$ 10", stockText: "", priceFound: true, hasPassword: false, finalUrl: "https://a.com/w1" };

  it("envía el stock etiquetado junto al precio", () => {
    const obs = toObservation(makeWatch("w1"), { ...base, stockParts: { text: ["Only 2 left"], meta: "instock" } });
    expect(obs.stock_text).toBe("meta=instock | text=Only 2 left");
  });

  it("informa el stock aunque no haya precio (página agotada)", () => {
    const obs = toObservation(makeWatch("w1"), { ...base, priceText: "", priceFound: false, stockParts: { text: ["Sold out"] } });
    expect(obs).toEqual({ ok: false, error: "selector de precio no encontrado", stock_text: "text=Sold out" });
  });

  it("sin señales no agrega stock_text", () => {
    expect(toObservation(makeWatch("w1"), base).stock_text).toBeUndefined();
  });
});
