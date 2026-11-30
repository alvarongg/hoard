import { beforeEach, describe, expect, it } from "vitest";
import { parseLooseNumber, suggestFields } from "@/shared/suggest";

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("parseLooseNumber", () => {
  it.each([
    ["$1.234,50", 1234.5],
    ["USD 1,234.50", 1234.5],
    ["1234.5", 1234.5],
    ["$ 1.299", 1299],
    ["sin precio", null],
  ])("%s → %s", (text, expected) => {
    expect(parseLooseNumber(text)).toBe(expected);
  });
});

describe("suggestFields", () => {
  it("usa itemprop=price y og:title", () => {
    document.head.innerHTML = '<meta property="og:title" content="Zelda OOT">';
    document.body.innerHTML = '<span itemprop="price" content="49.99">$49.99</span>';
    const s = suggestFields(document);
    expect(s.price).toMatchObject({ sample: "49.99", source: "itemprop/meta" });
    expect(s.name).toMatchObject({ sample: "Zelda OOT", source: "og:title" });
  });

  it("usa meta product:price:amount", () => {
    document.head.innerHTML = '<meta property="product:price:amount" content="10.00">';
    expect(suggestFields(document).price?.sample).toBe("10.00");
  });

  it("ubica en la página el precio y nombre de JSON-LD Product", () => {
    document.head.innerHTML = `<script type="application/ld+json">${JSON.stringify({
      "@graph": [{ "@type": "Product", name: "Mario 64", offers: { "@type": "Offer", price: "1234.50" } }],
    })}</script>`;
    document.body.innerHTML = '<h1>Mario 64</h1><span class="p">$ 1.234,50</span>';
    const s = suggestFields(document);
    expect(s.price).toMatchObject({ sample: "$ 1.234,50", source: "json-ld" });
    expect(s.name?.el.tagName).toBe("H1");
  });

  it("ignora JSON-LD inválido y devuelve vacío", () => {
    document.head.innerHTML = '<script type="application/ld+json">{no json</script>';
    expect(suggestFields(document)).toEqual({});
  });
});
