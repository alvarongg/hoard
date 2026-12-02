// Extractor que se inyecta en la página con chrome.scripting.executeScript.
// IMPORTANTE: `extractInPage` debe ser AUTOCONTENIDA (se serializa con
// toString): no puede referenciar imports ni variables del módulo.
import type { PageReading, Selectors } from "@/types";

export interface ExtractOptions {
  /** Selectores de respaldo (adaptador de sitio); se usan si los del watch fallan. */
  fallback?: Selectors;
  /** Título del ítem de la wishlist (para elegir la mejor coincidencia en búsquedas). */
  title?: string;
  /** Regex propia de stock del watch: también elige qué frase de la página se envía. */
  stockRegex?: string;
}

/**
 * Lee nombre/precio/stock con la cadena css → xpath → css2 (respaldo) → texto parecido (primero
 * los selectores del watch, luego los del adaptador), lee SIEMPRE los datos
 * estructurados de la página (JSON-LD, microdata, meta) y reintenta hasta
 * `waitMs` esperando el precio (SPA). Devuelve siempre un objeto; nunca lanza.
 */
export async function extractInPage(
  selectors: Selectors,
  waitMs: number,
  textCap: number,
  opts: ExtractOptions = {},
): Promise<PageReading> {
  type Sel = NonNullable<Selectors["price"]>;
  const fallback: Selectors = opts.fallback ?? {};
  const norm = (t: string | null | undefined): string => (t ?? "").replace(/\s+/g, " ").trim().slice(0, textCap);

  // Precios partidos en varios nodos (Mercado Libre: símbolo + fracción + centavos).
  const moneyText = (el: Element): string => {
    const root = el.matches('[class*="money-amount"]') ? el : (el.querySelector('[class*="money-amount"]') ?? el);
    const frac = root.querySelector('[class*="money-amount__fraction"]');
    if (!frac) return "";
    const cents = root.querySelector('[class*="money-amount__cents"]');
    const sym = root.querySelector('[class*="money-amount__currency-symbol"]');
    return norm(`${sym?.textContent ?? ""} ${frac.textContent ?? ""}${cents ? `,${cents.textContent ?? ""}` : ""}`);
  };
  const valueOf = (el: Element, attr: Sel["attr"]): string => {
    if (attr) return norm(el.getAttribute(attr));
    const money = moneyText(el);
    if (money) return money;
    const inner = (el as HTMLElement).innerText;
    return norm(typeof inner === "string" && inner.trim() ? inner : el.textContent);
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
  const byCss2 = (s: Sel): Element | null => {
    try {
      return s.css2 ? document.querySelector(s.css2) : null;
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
  const readOne = (s: Sel | undefined): string => {
    if (!s) return "";
    for (const find of [byCss, byXpath, byCss2, byText]) {
      const el = find(s);
      const v = el ? valueOf(el, s.attr) : "";
      if (v) return v;
    }
    return "";
  };
  type Field = "name" | "price" | "stock";
  const read = (f: Field): string => readOne(selectors[f]) || readOne(fallback[f]);

  // ---------- datos estructurados ----------
  const availWords = (raw: unknown): string => {
    const k = String(raw ?? "").split("/").pop()!.toLowerCase().replace(/[^a-z]/g, "");
    if (!k) return "";
    if (/^(outofstock|soldout|discontinued|oos|nostock)$/.test(k)) return "Out of stock";
    if (/^(instock|onlineonly|limitedavailability|available|inventoryavailable)$/.test(k)) return "In stock";
    if (/^(preorder|presale)$/.test(k)) return "Pre-order";
    if (/^backorder$/.test(k)) return "Backorder";
    if (/^instoreonly$/.test(k)) return "In store only";
    return "";
  };
  const normPrice = (raw: unknown): string => {
    const s = String(raw ?? "").trim();
    if (/^\d+(\.\d{1,2})?$/.test(s)) return Number(s).toFixed(2);
    return s;
  };
  const metaContent = (sel: string): string => document.querySelector(sel)?.getAttribute("content")?.trim() ?? "";
  type Raw = Record<string, unknown>;
  const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
  const isType = (n: Raw, ...types: string[]): boolean => asList(n["@type"]).some((t) => types.includes(String(t)));

  const readStructured = (): PageReading["structured"] => {
    // 1) JSON-LD
    type O = { price: string; currency: string; avail: string; range: boolean; inventory: string };
    const offers: O[] = [];
    let name = "";
    const inventoryOf = (o: Raw): string => {
      const level = o.inventoryLevel as unknown;
      const raw = level && typeof level === "object" ? ((level as Raw).value ?? (level as Raw).minValue) : level;
      return raw === undefined || raw === null || !/^\d{1,6}$/.test(String(raw).trim()) ? "" : String(raw).trim();
    };
    const collectOffer = (o: Raw): void => {
      const spec = (asList(o.priceSpecification)[0] ?? {}) as Raw;
      if (isType(o, "AggregateOffer") && o.offers) {
        for (const x of asList(o.offers)) collectOffer(x as Raw);
        return;
      }
      const price = o.price ?? spec.price ?? o.lowPrice;
      if (price === undefined || price === null || String(price) === "") return;
      const range = o.lowPrice !== undefined && o.highPrice !== undefined && String(o.lowPrice) !== String(o.highPrice);
      offers.push({
        price: normPrice(price),
        currency: String(o.priceCurrency ?? spec.priceCurrency ?? ""),
        avail: availWords(o.availability),
        range,
        inventory: inventoryOf(o),
      });
    };
    const visit = (node: unknown, depth: number): void => {
      if (depth > 6 || !node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
      const n = node as Raw;
      if (n["@graph"]) visit(n["@graph"], depth + 1);
      if (isType(n, "Product", "ProductGroup", "IndividualProduct", "Vehicle")) {
        if (!name && typeof n.name === "string") name = n.name;
        for (const o of asList(n.offers)) collectOffer(o as Raw);
        for (const v of asList(n.hasVariant)) visit(v, depth + 1);
      }
    };
    for (const s of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
      try {
        visit(JSON.parse(s.textContent ?? ""), 0);
      } catch {
        /* JSON-LD roto: se ignora */
      }
    }
    if (offers.length) {
      const first = offers[0];
      const distinct = new Set(offers.map((o) => `${o.price}|${o.currency}`));
      const avail = first.avail || offers.find((o) => o.avail)?.avail || "";
      return {
        name: norm(name),
        price: first.price,
        currency: first.currency || metaContent('meta[property="product:price:currency"], meta[itemprop="priceCurrency"]'),
        availability: avail,
        inventory: offers.find((o) => o.inventory)?.inventory ?? "",
        ambiguous: distinct.size > 1 || offers.some((o) => o.range),
        source: "json-ld",
      };
    }
    // 2) Microdata y meta tags
    const propEl = document.querySelector('[itemprop="price"]');
    const amount = norm(
      propEl?.getAttribute("content") ??
        propEl?.textContent ??
        metaContent('meta[property="product:price:amount"], meta[property="og:price:amount"]'),
    );
    if (!amount) return null;
    const curEl = document.querySelector('[itemprop="priceCurrency"]');
    const availEl = document.querySelector('[itemprop="availability"]');
    const availRaw =
      availEl?.getAttribute("href") ??
      availEl?.getAttribute("content") ??
      availEl?.textContent ??
      metaContent('meta[property="product:availability"], meta[property="og:availability"]');
    return {
      name: norm(document.querySelector('[itemprop="name"]')?.getAttribute("content") ?? metaContent('meta[property="og:title"]')),
      price: normPrice(amount),
      currency: norm(
        curEl?.getAttribute("content") ?? curEl?.textContent ?? metaContent('meta[property="product:price:currency"], meta[property="og:price:currency"]'),
      ),
      availability: availWords(availRaw),
      ambiguous: document.querySelectorAll('[itemprop="price"]').length > 1 &&
        new Set(Array.from(document.querySelectorAll('[itemprop="price"]')).map((e) => e.getAttribute("content") ?? e.textContent?.trim())).size > 1,
      source: propEl ? "microdata" : "meta",
    };
  };

  // ---------- señales de stock en el DOM ----------
  const stockHint = (): "in" | "out" | "" => {
    if (document.querySelector("p.stock.out-of-stock, body.single-product .product.outofstock, .single-product .outofstock")) return "out";
    const OUT = /agotad|sin stock|sin existencias|no disponible|sold out|out of stock|currently unavailable|esgotad|indispon|no hay stock|temporarily out/i;
    const ADD = /add to (cart|bag|basket)|agregar al carrito|a[ñn]adir al carrito|comprar ahora|buy now|adicionar|comprar|a[ñn]adir a la cesta/i;
    const els = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]')).slice(0, 400);
    let firstAdd: Element | null = null;
    for (const el of els) {
      const text = norm((el as HTMLInputElement).value || (el as HTMLElement).innerText || el.textContent || el.getAttribute("aria-label"));
      if (!text) continue;
      if (OUT.test(text)) return "out";
      if (!firstAdd && ADD.test(text)) firstAdd = el;
    }
    if (!firstAdd) return "";
    const disabled =
      (firstAdd as HTMLButtonElement).disabled === true ||
      firstAdd.getAttribute("aria-disabled") === "true" ||
      /(^|[\s_-])disabled([\s_-]|$)/i.test(firstAdd.className?.toString() ?? "");
    return disabled ? "out" : "in";
  };

  // ---------- stock: señales con su origen (el backend las interpreta) ----------
  const STOCK_CANDIDATE = new RegExp(
    "(only|just)\\s+(\\d+|one)\\s+(left|remaining|in stock)|last\\s+(one|item|unit|piece|copy)|\\d+\\s+(left|remaining)|in stock\\s*[(:]\\s*\\d+|low stock|limited stock|few left|out of stock|sold out|unavailable|pre-?order|" +
      "solo\\s+(queda|quedan|hay)|quedan?\\s+\\d+|[uú]ltim[oa]s?\\s+unidad|agotad|sin stock|sin existencias|no disponible|preventa|" +
      "esgotad|restam|[uú]ltima unidade|pr[eé]-?venda|dernier|plus que|il (n'en )?reste|[eé]puis|rupture|pr[eé]commande|" +
      "nur noch|ausverkauft|vorbestell|nicht (mehr )?(verf|liefer)|letzte|ultim[oa]\\s+(pezzo|disponibile)|solo\\s+\\d+\\s+disponibil|esaurit|prevendita|在庫|残り|売り切れ|予約|品切れ|完売",
    "i",
  );
  let customStock: RegExp | null = null;
  try {
    customStock = opts.stockRegex ? new RegExp(opts.stockRegex.replace(/\(\?P</g, "(?<"), "i") : null;
  } catch {
    customStock = null;
  }
  const stockPhrases = (): string[] => {
    const skip = "nav,footer,header,aside,script,style,noscript,[class*=related],[class*=recommend],[class*=carousel],[class*=similar],[class*=cookie],[id*=cookie]";
    const found: string[] = [];
    const seen = new Set<string>();
    const nodes = Array.from(document.body?.querySelectorAll("p,span,div,li,strong,b,em,small,label,td,h2,h3,h4,a,button") ?? []).slice(0, 4000);
    for (const el of nodes) {
      const raw = norm(el.textContent);
      if (!raw || raw.length > 100 || el.closest(skip)) continue;
      if (!STOCK_CANDIDATE.test(raw) && !(customStock && customStock.test(raw))) continue;
      const key = raw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(raw);
      if (found.length >= 2) break;
    }
    return found;
  };
  const stockAttr = (): string => {
    const el = document.querySelector("[data-stock],[data-inventory],[data-stock-quantity],[data-available-quantity],[data-qty-available]");
    if (!el) return "";
    for (const a of ["data-stock", "data-inventory", "data-stock-quantity", "data-available-quantity", "data-qty-available"]) {
      const v = el.getAttribute(a)?.trim();
      if (v && /^\d{1,6}$/.test(v)) return v;
    }
    return "";
  };
  const stockParts = (structured: PageReading["structured"]): PageReading["stockParts"] => {
    const metaAvail = metaContent('meta[property="product:availability"], meta[property="og:availability"], meta[name="availability"]');
    const hint = stockHint();
    return {
      sel: read("stock"),
      ld: structured?.availability ?? "",
      inv: structured?.inventory ?? "",
      meta: metaAvail,
      attr: stockAttr(),
      text: stockPhrases(),
      dom: hint === "out" ? "Out of stock" : hint === "in" ? "In stock" : "",
    };
  };

  // ---------- desafíos anti-bot (solo se detectan; nunca se resuelven) ----------
  const isChallenge = (): boolean => {
    const t = document.title ?? "";
    if (/just a moment|attention required|un momento|verify you are human|access denied|robot check|are you a robot|captcha|acceso denegado|verificaci[oó]n de seguridad/i.test(t)) return true;
    return Boolean(
      document.querySelector(
        '#challenge-form, #cf-challenge-running, #challenge-running, .cf-turnstile, #cf-wrapper, form[action*="validateCaptcha"], iframe[src*="challenges.cloudflare.com"], iframe[src*="recaptcha"], iframe[src*="hcaptcha"], #px-captcha',
      ),
    );
  };

  // ---------- PriceCharting: búsqueda → mejor coincidencia ----------
  const findSearchHit = (): string => {
    if (document.querySelector("h1#product_name") || !opts.title) return "";
    const want = words(opts.title);
    let best = "";
    let bestScore = 0;
    for (const row of Array.from(document.querySelectorAll("#games_table tbody tr, table.games_table tbody tr"))) {
      const a = row.querySelector("td.title a") as HTMLAnchorElement | null;
      if (!a?.href) continue;
      const w = words(`${norm(a.textContent)} ${norm(row.querySelector("td.console")?.textContent)}`);
      let inter = 0;
      want.forEach((x) => w.has(x) && inter++);
      const score = inter / (want.size + w.size - inter || 1);
      if (score > bestScore) {
        bestScore = score;
        best = a.href;
      }
    }
    return bestScore >= 0.3 ? best : "";
  };

  const wantsAdapterPage = selectors.adapter === "pricecharting" || fallback.adapter === "pricecharting";
  const deadline = Date.now() + Math.max(0, waitMs);
  let priceText = read("price");
  let structured = readStructured();
  while (!priceText && !structured?.price && Date.now() < deadline) {
    if (wantsAdapterPage && findSearchHit()) break;
    await new Promise((r) => setTimeout(r, 300));
    priceText = read("price");
    structured = readStructured();
  }
  const extraSelectors = { ...(fallback.extra ?? {}), ...(selectors.extra ?? {}) };
  const extraTexts: Record<string, string> = {};
  for (const [k, s] of Object.entries(extraSelectors).slice(0, 20)) {
    const v = readOne(s);
    if (v && /\d/.test(v)) extraTexts[k] = v.slice(0, 200);
  }
  const searchHit = wantsAdapterPage ? findSearchHit() : "";
  return {
    nameText: read("name") || structured?.name || "",
    priceText,
    stockText: read("stock"),
    stockParts: stockParts(structured),
    priceFound: Boolean(priceText || structured?.price || (wantsAdapterPage && Object.keys(extraTexts).length)),
    hasPassword: Boolean(document.querySelector("input[type=password]")),
    finalUrl: location.href,
    structured,
    extraTexts,
    stockHint: stockHint(),
    challenge: isChallenge(),
    ...(searchHit ? { searchHit } : {}),
    multiPrice: Boolean(structured?.ambiguous),
  };
}
