// Sugerencias automáticas para pre-seleccionar nombre y precio.
// Fuentes: itemprop/meta (product:price:amount, og:title) y JSON-LD Product/offers.
import { collapse } from "./selector";

export interface Suggestion {
  el: Element;
  sample: string;
  source: string;
}

export interface Suggestions {
  name?: Suggestion;
  price?: Suggestion;
}

/** "$1.234,50" / "1,234.50" / "1234.5" → número, o null. */
export function parseLooseNumber(text: string): number | null {
  const m = text.replace(/\s/g, "").match(/\d[\d.,]*/);
  if (!m) return null;
  let s = m[0].replace(/[.,]+$/, "");
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  const sep = Math.max(lastDot, lastComma);
  if (sep >= 0 && s.length - sep - 1 <= 2) {
    s = `${s.slice(0, sep).replace(/[.,]/g, "")}.${s.slice(sep + 1)}`;
  } else {
    s = s.replace(/[.,]/g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function leafElements(doc: Document): Element[] {
  return Array.from(doc.body?.querySelectorAll("*") ?? []).filter(
    (e) => e.children.length === 0 && !["SCRIPT", "STYLE", "NOSCRIPT"].includes(e.tagName) && collapse(e.textContent),
  );
}

function findPriceElement(doc: Document, price: number): Element | undefined {
  return leafElements(doc).find((e) => {
    const n = parseLooseNumber(e.textContent ?? "");
    return n !== null && Math.abs(n - price) < 0.005;
  });
}

function findNameElement(doc: Document, name: string): Element | undefined {
  const want = collapse(name).toLowerCase();
  const leaves = leafElements(doc).filter((e) => collapse(e.textContent).toLowerCase() === want);
  return leaves.find((e) => /^h[1-3]$/i.test(e.tagName)) ?? leaves[0];
}

function* jsonLdNodes(doc: Document): Generator<Record<string, unknown>> {
  for (const s of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    let data: unknown;
    try {
      data = JSON.parse(s.textContent ?? "");
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    while (stack.length) {
      const cur = stack.pop();
      if (Array.isArray(cur)) stack.push(...cur);
      else if (cur && typeof cur === "object") {
        yield cur as Record<string, unknown>;
        const graph = (cur as Record<string, unknown>)["@graph"];
        if (graph) stack.push(graph);
      }
    }
  }
}

function isProduct(node: Record<string, unknown>): boolean {
  const t = node["@type"];
  return Array.isArray(t) ? t.includes("Product") : t === "Product";
}

function offerPrice(node: Record<string, unknown>): number | null {
  const offers = node.offers;
  const list = Array.isArray(offers) ? offers : offers ? [offers] : [];
  for (const o of list as Record<string, unknown>[]) {
    const raw = o.price ?? o.lowPrice;
    const n = raw === undefined ? null : parseLooseNumber(String(raw));
    if (n !== null) return n;
  }
  return null;
}

/** Calcula sugerencias; el usuario siempre confirma. */
export function suggestFields(doc: Document): Suggestions {
  const out: Suggestions = {};

  const priceMeta = doc.querySelector('meta[property="product:price:amount"], meta[itemprop="price"]');
  const priceProp = doc.querySelector('[itemprop="price"]');
  const priceEl = priceProp ?? priceMeta;
  if (priceEl) {
    const sample = collapse(priceEl.getAttribute("content") ?? priceEl.textContent);
    if (sample) out.price = { el: priceEl, sample, source: "itemprop/meta" };
  }
  const ogTitle = doc.querySelector('meta[property="og:title"]');
  const nameProp = doc.querySelector('[itemprop="name"]');

  for (const node of jsonLdNodes(doc)) {
    if (!isProduct(node)) continue;
    if (!out.price) {
      const p = offerPrice(node);
      const el = p === null ? undefined : findPriceElement(doc, p);
      if (el) out.price = { el, sample: collapse(el.textContent), source: "json-ld" };
    }
    if (typeof node.name === "string") {
      const el = findNameElement(doc, node.name);
      if (el) out.name = { el, sample: collapse(el.textContent), source: "json-ld" };
    }
    break;
  }
  if (!out.name && nameProp) {
    const sample = collapse(nameProp.getAttribute("content") ?? nameProp.textContent);
    if (sample) out.name = { el: nameProp, sample, source: "itemprop" };
  }
  if (!out.name && ogTitle) {
    const sample = collapse(ogTitle.getAttribute("content"));
    if (sample) out.name = { el: ogTitle, sample, source: "og:title" };
  }
  return out;
}
