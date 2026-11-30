import { describe, it, expect } from "vitest";
import { detectMarketplace } from "./marketplace";

describe("detectMarketplace", () => {
  it.each([
    ["https://www.ebay.com/itm/123", "ebay", "#e53238"],
    ["https://www.ebay.com.au/itm/1", "ebay", "#e53238"],
    ["https://www.amazon.com/dp/B000", "amazon", "#ff9900"],
    ["https://amazon.co.jp/dp/B000", "amazon", "#ff9900"],
    ["https://amzn.to/3abc", "amazon", "#ff9900"],
    ["https://articulo.mercadolibre.com.ar/MLA-1-x", "mercadolibre", "#ffe600"],
    ["https://produto.mercadolivre.com.br/MLB-1", "mercadolibre", "#ffe600"],
    ["https://zenmarket.jp/en/auction.aspx?itemCode=1", "zenmarket", "#1d4ed8"],
    ["https://www.facebook.com/marketplace/item/123", "marketplace", "#ffffff"],
  ])("%s -> %s", (url, id, bg) => {
    const info = detectMarketplace(url);
    expect(info.id).toBe(id);
    expect(info.bg).toBe(bg);
  });

  it("uses a black tag with the domain for any other site", () => {
    const info = detectMarketplace("https://www.tienda-retro.com.ar/p/1");
    expect(info).toMatchObject({ id: "other", bg: "#000000", fg: "#ffffff" });
    expect(info.label).toBe("tienda-retro.com.ar");
  });

  it("does not treat plain facebook pages or look-alike hosts as a marketplace", () => {
    expect(detectMarketplace("https://www.facebook.com/somepage").id).toBe("other");
    expect(detectMarketplace("https://ebay.com.evil.example/x").id).toBe("other");
    expect(detectMarketplace("https://notebay.com/x").id).toBe("other");
    expect(detectMarketplace("not a url").id).toBe("other");
  });
});
