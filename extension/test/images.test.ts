// Detección de imágenes de una página (jsdom).
import { describe, expect, it } from "vitest";
import { bestFromSrcset, candidateForElement, collectImages, parseSrcset, resolveImageUrl } from "@/shared/images";

const BASE = "https://shop.example/product/1";

function page(html: string): Document {
  document.documentElement.innerHTML = `<head></head><body>${html}</body>`;
  return document;
}

describe("srcset", () => {
  it("elige la entrada de mayor ancho", () => {
    const best = bestFromSrcset("/s.jpg 320w, /m.jpg 800w, /l.jpg 1600w", BASE);
    expect(best?.url).toBe("https://shop.example/l.jpg");
    expect(best?.score).toBe(1600);
  });
  it("compara descriptores de densidad y entradas sin descriptor", () => {
    expect(bestFromSrcset("/a.jpg 1x,/b.jpg 2x", BASE)?.url).toBe("https://shop.example/b.jpg");
    expect(parseSrcset("/only.jpg")).toEqual([{ url: "/only.jpg", score: 1000 }]);
  });
  it("tolera URLs data: con comas", () => {
    const e = parseSrcset("data:image/png;base64,AAAA 1x, /big.png 2x");
    expect(e.map((x) => x.url)).toEqual(["data:image/png;base64,AAAA", "/big.png"]);
  });
  it("vacío o inválido devuelve null", () => {
    expect(bestFromSrcset("", BASE)).toBeNull();
    expect(bestFromSrcset(null, BASE)).toBeNull();
  });
});

describe("resolveImageUrl", () => {
  it("resuelve relativas y quita el fragmento", () => {
    expect(resolveImageUrl("../i/a.png#x", BASE)).toBe("https://shop.example/i/a.png");
  });
  it("acepta data:image y blob:, rechaza svg, javascript y vacíos", () => {
    expect(resolveImageUrl("data:image/png;base64,AA", BASE)).toMatch(/^data:image\/png/);
    expect(resolveImageUrl("blob:https://shop.example/abc", BASE)).toBe("blob:https://shop.example/abc");
    expect(resolveImageUrl("data:image/svg+xml;base64,AA", BASE)).toBeNull();
    expect(resolveImageUrl("/logo.svg", BASE)).toBeNull();
    expect(resolveImageUrl("javascript:alert(1)", BASE)).toBeNull();
    expect(resolveImageUrl("  ", BASE)).toBeNull();
    expect(resolveImageUrl(null, BASE)).toBeNull();
  });
});

describe("collectImages", () => {
  it("usa la mayor resolución del srcset y lo ordena primero", () => {
    const doc = page(`<img src="/small.jpg" srcset="/m.jpg 400w, /xl.jpg 2000w" width="400" height="300">
      <img src="/other.jpg" width="200" height="200">`);
    const found = collectImages(doc, BASE);
    expect(found[0]?.url).toBe("https://shop.example/xl.jpg");
    expect(found.map((c) => c.url)).toContain("https://shop.example/other.jpg");
  });
  it("resuelve lazy-load (data-src) y <picture><source>", () => {
    const doc = page(`<img data-src="/lazy.jpg" src="data:image/gif;base64,R0lGOD" width="300" height="300">
      <picture><source srcset="/pic-1200.webp 1200w, /pic-600.webp 600w"><img src="/fallback.jpg" width="500" height="500"></picture>`);
    const urls = collectImages(doc, BASE).map((c) => c.url);
    expect(urls).toContain("https://shop.example/lazy.jpg");
    expect(urls).toContain("https://shop.example/pic-1200.webp");
    expect(urls).not.toContain("https://shop.example/pic-600.webp");
  });
  it("prefiere el enlace directo a la imagen grande que envuelve a la miniatura", () => {
    const doc = page(`<a href="/full/photo-big.jpg"><img src="/thumb/photo.jpg" width="100" height="100"></a>`);
    const found = collectImages(doc, BASE);
    const big = found.find((c) => c.url.endsWith("photo-big.jpg"));
    expect(big?.kind).toBe("link");
    expect(big?.el?.tagName).toBe("IMG");
  });
  it("incluye og:image, twitter:image y JSON-LD", () => {
    document.head.innerHTML = `<meta property="og:image" content="/og.jpg"><meta name="twitter:image" content="/tw.jpg">
      <script type="application/ld+json">{"@type":"Product","image":["/ld1.jpg",{"url":"/ld2.jpg"}],"offers":{"image":"/ld3.jpg"}}</script>`;
    const urls = collectImages(document, BASE).map((c) => c.url);
    for (const f of ["og", "tw", "ld1", "ld2", "ld3"]) expect(urls).toContain(`https://shop.example/${f}.jpg`);
  });
  it("detecta background-image con url()", () => {
    const doc = page(`<div id="hero" style="background-image:url('/bg/hero.jpg')"></div>`);
    const hero = collectImages(doc, BASE).find((c) => c.url.endsWith("hero.jpg"));
    expect(hero?.kind).toBe("background");
    expect(hero?.el?.id).toBe("hero");
  });
  it("descarta íconos diminutos y svg, y no duplica URLs repetidas", () => {
    const doc = page(`<img src="/pixel.gif" width="1" height="1"><img src="/logo.svg" width="300" height="300">
      <img src="/dup.jpg" width="300" height="300"><img src="/dup.jpg" width="300" height="300">`);
    const urls = collectImages(doc, BASE).map((c) => c.url);
    expect(urls).not.toContain("https://shop.example/pixel.gif");
    expect(urls.filter((u) => u.endsWith("dup.jpg"))).toHaveLength(1);
    expect(urls.some((u) => u.endsWith(".svg"))).toBe(false);
  });
  it("candidateForElement sube por los ancestros", () => {
    const doc = page(`<div id="hero" style="background-image:url('/bg.jpg')"><span id="inner">x</span></div>`);
    const found = collectImages(doc, BASE);
    expect(candidateForElement(found, doc.getElementById("inner"))?.url).toBe("https://shop.example/bg.jpg");
    expect(candidateForElement(found, doc.body)).toBeNull();
  });
});
