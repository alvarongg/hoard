import { beforeEach, describe, expect, it } from "vitest";
import { buildCssSelector, buildFieldSelector, buildXPath, isStableClass, isStableId } from "@/shared/selector";

function html(body: string): void {
  document.body.innerHTML = body;
}

describe("estabilidad de id y clases", () => {
  it("acepta ids escritos a mano y rechaza autogenerados", () => {
    expect(isStableId("product-price")).toBe(true);
    expect(isStableId("react-select-12345")).toBe(false);
    expect(isStableId("a1b2c3d4")).toBe(false);
    expect(isStableId("1abc")).toBe(false);
  });
  it("rechaza clases hash de CSS-in-JS", () => {
    expect(isStableClass("price")).toBe(true);
    expect(isStableClass("css-1a2b3c")).toBe(false);
    expect(isStableClass("sc-bdnylx")).toBe(false);
    expect(isStableClass("x9f8e7d6c")).toBe(false);
    expect(isStableClass("active")).toBe(false);
  });
});

describe("buildCssSelector", () => {
  beforeEach(() => html(""));

  it("prioriza un id estable", () => {
    html('<div><span id="price" class="x">10</span></div>');
    expect(buildCssSelector(document.getElementById("price")!)).toBe("#price");
  });

  it("ignora un id autogenerado y usa data-testid", () => {
    html('<span id="r-123456" data-testid="price">10</span><span data-testid="other">1</span>');
    expect(buildCssSelector(document.querySelector("[data-testid=price]")!)).toBe('span[data-testid="price"]');
  });

  it("usa itemprop y luego aria-label", () => {
    html('<b itemprop="price">1</b><i itemprop="name">n</i>');
    expect(buildCssSelector(document.querySelector("b")!)).toBe('b[itemprop="price"]');
    html('<button aria-label="Comprar">a</button><button>b</button>');
    expect(buildCssSelector(document.querySelector("button")!)).toBe('button[aria-label="Comprar"]');
  });

  it("usa clases estables y descarta las hash", () => {
    html('<p class="css-1a2b3c price">1</p><p class="css-9z8y7x other">2</p>');
    const css = buildCssSelector(document.querySelector("p")!);
    expect(css).toBe("p.price");
  });

  it("cae a una ruta nth-of-type cuando no hay nada estable", () => {
    html('<div><p class="css-aaa111">a</p><p class="css-bbb222">b</p></div>');
    const target = document.querySelectorAll("p")[1];
    const css = buildCssSelector(target);
    expect(css).toContain("nth-of-type(2)");
    expect(document.querySelector(css)).toBe(target);
  });

  it("siempre devuelve un selector único para el elemento", () => {
    html('<ul><li><a>1</a></li><li><a>2</a></li><li><a>3</a></li></ul>');
    for (const a of Array.from(document.querySelectorAll("a"))) {
      expect(document.querySelectorAll(buildCssSelector(a))).toHaveLength(1);
      expect(document.querySelector(buildCssSelector(a))).toBe(a);
    }
  });

  it("escapa caracteres especiales en ids", () => {
    html('<div id="my.price">1</div>');
    const css = buildCssSelector(document.getElementById("my.price")!);
    expect(document.querySelector(css)).toBe(document.getElementById("my.price"));
  });
});

describe("buildXPath y buildFieldSelector", () => {
  it("el xpath resuelve al mismo elemento", () => {
    html("<div><span>a</span><span>b</span></div>");
    const el = document.querySelectorAll("span")[1];
    const xp = buildXPath(el);
    const r = document.evaluate(xp, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
    expect(r.singleNodeValue).toBe(el);
  });

  it("guarda sample con el texto leído", () => {
    html('<span id="p">  $ 1.299,50 </span>');
    const f = buildFieldSelector(document.getElementById("p")!);
    expect(f).toMatchObject({ css: "#p", sample: "$ 1.299,50", attr: null });
  });

  it("usa attr content para meta", () => {
    document.head.innerHTML = '<meta property="product:price:amount" content="99.90">';
    const f = buildFieldSelector(document.querySelector("meta")!);
    expect(f.attr).toBe("content");
    expect(f.sample).toBe("99.90");
  });

  it("usa attr content para itemprop vacío con content", () => {
    html('<span itemprop="price" content="12.5"></span>');
    expect(buildFieldSelector(document.querySelector("span")!).attr).toBe("content");
  });
});
