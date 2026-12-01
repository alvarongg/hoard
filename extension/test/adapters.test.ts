import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { adapterFor, cleanWatchUrl, fallbackFor, PRICECHARTING_SELECTORS } from "@/shared/adapters";
import { extractInPage } from "@/shared/extract";
import { toObservation } from "@/background/runner";
import type { PageReading, Selectors } from "@/types";
import { makeWatch } from "./helpers";

const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const load = (name: string): void => {
  document.documentElement.innerHTML = readFileSync(join(dir, name), "utf8");
};

/** Lee la fixture como lo hace el service worker: selectores del watch + respaldo del adaptador. */
async function readFixture(file: string, url: string, selectors: Selectors = {}, title = ""): Promise<PageReading> {
  load(file);
  return extractInPage(selectors, 0, 300, { fallback: fallbackFor(url, selectors), title });
}

beforeEach(() => {
  document.documentElement.innerHTML = "<head></head><body></body>";
});

describe("adaptadores de sitio", () => {
  it("detecta el adaptador por host", () => {
    expect(adapterFor("https://articulo.mercadolibre.com.ar/MLA-1")?.id).toBe("mercadolibre");
    expect(adapterFor("https://www.ebay.com/itm/1")?.id).toBe("ebay");
    expect(adapterFor("https://www.amazon.com/dp/B0")?.id).toBe("amazon");
    expect(adapterFor("https://zenmarket.jp/en/auction.aspx?itemCode=1")?.id).toBe("zenmarket");
    expect(adapterFor("https://www.pricecharting.com/game/x/y")?.id).toBe("pricecharting");
    expect(adapterFor("https://tienda.example.com/p")).toBeNull();
  });

  it("Mercado Libre: une símbolo + fracción + centavos, nombre y stock", async () => {
    const r = await readFixture("mercadolibre.html", "https://articulo.mercadolibre.com.ar/MLA-1");
    expect(r).toMatchObject({ nameText: "Consola Nintendo Switch OLED 64gb", priceText: "$ 458.999,50", priceFound: true, stockHint: "in" });
    expect(r.stockText).toContain("disponibles");
  });

  it("eBay: precio, título y stock", async () => {
    const r = await readFixture("ebay.html", "https://www.ebay.com/itm/1");
    expect(r).toMatchObject({ nameText: "Super Mario 64 Nintendo 64 Cart Only", priceText: "US $42.50", stockText: "Last One", priceFound: true });
  });

  it("Amazon: precio fuera de pantalla, título y disponibilidad", async () => {
    const r = await readFixture("amazon.html", "https://www.amazon.com/dp/B0");
    expect(r).toMatchObject({ nameText: "The Legend of Zelda: Tears of the Kingdom", priceText: "$59.99", stockText: "In Stock", stockHint: "in" });
  });

  it("ZenMarket: JSON-LD en JPY manda sobre el selector", async () => {
    const r = await readFixture("zenmarket.html", "https://zenmarket.jp/en/auction.aspx?itemCode=1");
    expect(r.structured).toMatchObject({ price: "8800.00", currency: "JPY", availability: "In stock", ambiguous: false });
    const obs = toObservation(makeWatch("w", "zenmarket.jp"), r);
    expect(obs).toMatchObject({ ok: true, price_text: "JPY 8800.00", stock_text: expect.stringContaining("In stock") });
    expect(obs.picked_price_text).toBe("¥8,800");
  });

  it("PriceCharting: producto con extras (guion '-' se descarta)", async () => {
    const url = "https://www.pricecharting.com/game/nintendo-64/zelda-ocarina-of-time";
    const r = await readFixture("pricecharting-product.html", url, PRICECHARTING_SELECTORS);
    expect(r.extraTexts).toEqual({ loose: "$38.50", cib: "$74.00", new: "$410.00", graded: "$960.00", manual_only: "$12.25" });
    const obs = toObservation(makeWatch("w", "pricecharting.com", { selectors: PRICECHARTING_SELECTORS }), { ...r, resolvedUrl: url });
    expect(obs).toMatchObject({ ok: true, price_text: "$74.00", resolved_url: url });
    expect(obs.extra_texts?.loose).toBe("$38.50");
  });

  it("PriceCharting: de la búsqueda elige la mejor coincidencia", async () => {
    const r = await readFixture("pricecharting-search.html", "https://www.pricecharting.com/search-products?q=zelda", PRICECHARTING_SELECTORS, "Zelda Ocarina of Time (Nintendo 64)");
    expect(r.priceFound).toBe(false);
    expect(r.searchHit).toBe("https://www.pricecharting.com/game/nintendo-64/zelda-ocarina-of-time");
  });
});

describe("datos estructurados y señales genéricas", () => {
  it("microdata (Tiendanube): precio, moneda y disponibilidad", async () => {
    const r = await readFixture("tiendanube.html", "https://tienda.example.com/taza");
    expect(r.structured).toMatchObject({ price: "8500.00", currency: "ARS", availability: "In stock", source: "microdata" });
  });

  it("meta product:price (WooCommerce): stock agotado por meta y por DOM", async () => {
    const r = await readFixture("woocommerce.html", "https://tienda.example.com/figura");
    expect(r.structured).toMatchObject({ price: "1999.90", currency: "ARS", availability: "Out of stock", source: "meta" });
    expect(r.stockHint).toBe("out");
    const obs = toObservation(makeWatch("w", "tienda.example.com"), r);
    expect(obs.stock_text).toContain("Out of stock");
  });

  it("variantes con precios distintos: el JSON-LD es ambiguo y manda el elemento marcado", async () => {
    const sel: Selectors = { price: { css: "#price", xpath: "", sample: "", attr: null } };
    const r = await readFixture("shopify-variants.html", "https://tienda.example.com/remera?variant=2", sel);
    expect(r.structured?.ambiguous).toBe(true);
    expect(r.multiPrice).toBe(true);
    const obs = toObservation(makeWatch("w", "tienda.example.com"), r);
    expect(obs.price_text).toBe("USD 12.00");
    expect(obs.structured_price_text).toBeUndefined();
    expect(obs.stock_text).toBe("text=Agotado");
  });

  it("desafío anti-bot: se informa sin intentar resolverlo", async () => {
    const r = await readFixture("cloudflare.html", "https://tienda.example.com/x");
    expect(r.challenge).toBe(true);
    expect(toObservation(makeWatch("w"), r)).toEqual({ ok: false, error: "requiere verificación del navegador" });
  });

  it("login: input password sin precio", async () => {
    const r = await readFixture("login-wall.html", "https://tienda.example.com/x");
    expect(r.hasPassword).toBe(true);
    expect(toObservation(makeWatch("w"), r)).toEqual({ ok: false, error: "requiere iniciar sesión" });
  });

  it("botón de compra deshabilitado se lee como sin stock", async () => {
    document.body.innerHTML = '<button disabled>Add to cart</button><span itemprop="price" content="5">5</span>';
    const r = await extractInPage({}, 0, 300);
    expect(r.stockHint).toBe("out");
  });
});

describe("cleanWatchUrl", () => {
  it("conserva variantes y quita tracking y fragmento", () => {
    expect(cleanWatchUrl("https://x.com/p?color=rojo&utm_source=a&fbclid=1&attributes=COLOR_ID%3A1#reviews")).toBe(
      "https://x.com/p?color=rojo&attributes=COLOR_ID%3A1",
    );
  });
});
