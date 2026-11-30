import { beforeEach, describe, expect, it } from "vitest";
import { extractInPage } from "@/shared/extract";
import type { FieldSelector, Selectors } from "@/types";

const sel = (over: Partial<FieldSelector>): FieldSelector => ({ css: "", xpath: "", sample: "", attr: null, ...over });

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("extractInPage", () => {
  it("lee por css y colapsa espacios", async () => {
    document.body.innerHTML = '<h1 id="n"> The   Legend\n of Zelda </h1><b id="p">$ 10</b>';
    const s: Selectors = { name: sel({ css: "#n" }), price: sel({ css: "#p" }) };
    const r = await extractInPage(s, 0, 300);
    expect(r).toMatchObject({ nameText: "The Legend of Zelda", priceText: "$ 10", priceFound: true, stockText: "" });
  });

  it("cae a xpath si el css ya no existe", async () => {
    document.body.innerHTML = "<div><span>5</span></div>";
    const r = await extractInPage({ price: sel({ css: "#gone", xpath: "/html/body/div/span" }) }, 0, 300);
    expect(r.priceText).toBe("5");
  });

  it("cae a texto parecido si css y xpath fallan", async () => {
    document.body.innerHTML = "<p>Stock disponible ahora</p><p>otra cosa</p>";
    const r = await extractInPage({ stock: sel({ css: "#x", xpath: "/nope", sample: "Stock disponible" }), price: sel({ css: "#x" }) }, 0, 300);
    expect(r.stockText).toBe("Stock disponible ahora");
  });

  it("lee atributo content", async () => {
    document.body.innerHTML = '<meta itemprop="price" content="42.00">';
    const r = await extractInPage({ price: sel({ css: "meta", attr: "content" }) }, 0, 300);
    expect(r.priceText).toBe("42.00");
  });

  it("reporta priceFound=false cuando no hay selector de precio válido", async () => {
    document.body.innerHTML = "<p>nada</p>";
    const r = await extractInPage({ price: sel({ css: "#missing", sample: "$ 99" }) }, 0, 300);
    expect(r.priceFound).toBe(false);
  });

  it("espera a que un SPA renderice el precio", async () => {
    document.body.innerHTML = "<div id=app></div>";
    setTimeout(() => (document.getElementById("app")!.innerHTML = '<i id="late">7</i>'), 100);
    const r = await extractInPage({ price: sel({ css: "#late" }) }, 2000, 300);
    expect(r.priceText).toBe("7");
  });

  it("detecta input password y recorta el texto", async () => {
    document.body.innerHTML = `<input type="password"><span id="p">${"x".repeat(500)}</span>`;
    const r = await extractInPage({ price: sel({ css: "#p" }) }, 0, 50);
    expect(r.hasPassword).toBe(true);
    expect(r.priceText).toHaveLength(50);
  });
});
