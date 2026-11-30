// Extractor que se inyecta en la página con chrome.scripting.executeScript.
// IMPORTANTE: `extractInPage` debe ser AUTOCONTENIDA (se serializa con
// toString): no puede referenciar imports ni variables del módulo.
import type { PageReading, Selectors } from "@/types";

/**
 * Lee nombre/precio/stock con la cadena css → xpath → texto parecido y
 * reintenta hasta `waitMs` esperando el selector de precio (SPA).
 * Devuelve siempre un objeto; nunca lanza.
 */
export async function extractInPage(
  selectors: Selectors,
  waitMs: number,
  textCap: number,
): Promise<PageReading> {
  type Sel = NonNullable<Selectors["price"]>;
  const norm = (t: string | null | undefined): string => (t ?? "").replace(/\s+/g, " ").trim().slice(0, textCap);
  const valueOf = (el: Element, attr: Sel["attr"]): string => {
    if (attr) return norm(el.getAttribute(attr));
    const inner = (el as HTMLElement).innerText;
    return norm(typeof inner === "string" ? inner : el.textContent);
  };
  const byCss = (s: Sel): Element | null => {
    try {
      return s.css ? document.querySelector(s.css) : null;
    } catch {
      return null;
    }
  };
  const byXpath = (s: Sel): Element | null => {
    try {
      if (!s.xpath) return null;
      const r = document.evaluate(s.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
      return r.singleNodeValue as Element | null;
    } catch {
      return null;
    }
  };
  const words = (t: string): Set<string> => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const byText = (s: Sel): Element | null => {
    const target = norm(s.sample);
    if (!target) return null;
    const tw = words(target);
    let best: Element | null = null;
    let bestScore = 0;
    for (const el of Array.from(document.body?.querySelectorAll("*") ?? [])) {
      if (el.children.length > 0 || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
      const t = norm(el.textContent);
      if (!t) continue;
      if (t === target) return el;
      const w = words(t);
      let inter = 0;
      tw.forEach((x) => w.has(x) && inter++);
      const score = inter / (tw.size + w.size - inter || 1);
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return bestScore >= 0.6 ? best : null;
  };
  const read = (s: Sel | undefined): string => {
    if (!s) return "";
    for (const find of [byCss, byXpath, byText]) {
      const el = find(s);
      const v = el ? valueOf(el, s.attr) : "";
      if (v) return v;
    }
    return "";
  };

  const deadline = Date.now() + Math.max(0, waitMs);
  let priceText = read(selectors.price);
  while (!priceText && selectors.price && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300));
    priceText = read(selectors.price);
  }
  return {
    nameText: read(selectors.name),
    priceText,
    stockText: read(selectors.stock),
    priceFound: Boolean(priceText),
    hasPassword: Boolean(document.querySelector("input[type=password]")),
    finalUrl: location.href,
  };
}
