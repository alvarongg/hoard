// Generador de selectores robusto (módulo puro, testeado en jsdom).
// Prioridad: id estable > data-* estable > itemprop > aria-label > clases
// estables > ruta tag:nth-of-type.
import type { FieldSelector } from "@/types";

const STABLE_DATA_ATTRS = ["data-testid", "data-test", "data-qa", "data-cy", "data-hook", "data-automation-id"];
const GENERATED_PREFIX = /^(css|sc|jsx|svelte|emotion|styled|ember|react|radix|mui|chakra)[-_:]/i;
const STATE_CLASSES = new Set(["active", "selected", "hover", "focus", "open", "show", "hidden", "disabled"]);

/** ¿El id parece escrito a mano (no autogenerado)? */
export function isStableId(id: string): boolean {
  if (!id || id.length > 60) return false;
  if (!/^[A-Za-z][\w-]*$/.test(id)) return false;
  if (/\d{4,}/.test(id) || GENERATED_PREFIX.test(id)) return false;
  return !isHashLike(id);
}

function isHashLike(s: string): boolean {
  return /^(?=.*\d)(?=.*[a-z])[a-z0-9]{6,}$/i.test(s);
}

/** ¿La clase es semántica y estable (no hash de CSS-in-JS)? */
export function isStableClass(cls: string): boolean {
  if (!cls || cls.length > 40) return false;
  if (GENERATED_PREFIX.test(cls) || STATE_CLASSES.has(cls.toLowerCase())) return false;
  if (/\d{3,}/.test(cls) || isHashLike(cls)) return false;
  return /^[A-Za-z_][\w-]*$/.test(cls);
}

function escIdent(s: string): string {
  return s.replace(/[^\w-]/g, (c) => `\\${c}`).replace(/^(\d)/, "\\3$1 ");
}

function escAttr(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function tagOf(el: Element): string {
  return el.localName.toLowerCase();
}

/** Candidatos de segmento "propio" del elemento, de más a menos fiable. */
function localCandidates(el: Element): { css: string; anchored: boolean }[] {
  const tag = tagOf(el);
  const out: { css: string; anchored: boolean }[] = [];
  if (isStableId(el.id)) out.push({ css: `#${escIdent(el.id)}`, anchored: true });
  for (const a of STABLE_DATA_ATTRS) {
    const v = el.getAttribute(a);
    if (v && v.length <= 80 && !isHashLike(v)) out.push({ css: `${tag}[${a}="${escAttr(v)}"]`, anchored: false });
  }
  const prop = el.getAttribute("itemprop");
  if (prop) out.push({ css: `${tag}[itemprop="${escAttr(prop)}"]`, anchored: false });
  const aria = el.getAttribute("aria-label");
  if (aria && aria.length <= 80) out.push({ css: `${tag}[aria-label="${escAttr(aria)}"]`, anchored: false });
  const classes = Array.from(el.classList).filter(isStableClass).slice(0, 3);
  if (classes.length) out.push({ css: `${tag}.${classes.map(escIdent).join(".")}`, anchored: false });
  return out;
}

function nthOfType(el: Element): string {
  const parent = el.parentElement;
  const tag = tagOf(el);
  if (!parent) return tag;
  const same = Array.from(parent.children).filter((c) => tagOf(c) === tag);
  return same.length === 1 ? tag : `${tag}:nth-of-type(${same.indexOf(el) + 1})`;
}

function isUnique(doc: Document, css: string, el: Element): boolean {
  try {
    const found = doc.querySelectorAll(css);
    return found.length === 1 && found[0] === el;
  } catch {
    return false;
  }
}

function fullNthPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && tagOf(cur) !== "html") {
    parts.unshift(nthOfType(cur));
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

const DISAMBIGUATING_ATTRS = ["data-testid", "data-test", "data-qa", "data-hook", "data-limit", "data-type", "data-role", "name", "type", "role", "itemprop"];
const MAX_ANCHOR_DEPTH = 8;

function attrIsStable(v: string): boolean {
  return v.length <= 60 && !/\d{4,}/.test(v) && !isHashLike(v);
}

function classVariants(el: Element): string[] {
  const tag = tagOf(el);
  const classes = Array.from(el.classList).filter(isStableClass).slice(0, 3);
  return classes.length ? [`${tag}.${classes.map(escIdent).join(".")}`, `.${classes.map(escIdent).join(".")}`, tag] : [tag];
}

/**
 * Agrega a `base` un atributo (presente en `el`) o la AUSENCIA de un atributo (presente en los
 * hermanos parecidos) para que apunte solo a `el`. Evita caer a posiciones (nth-of-type).
 */
function disambiguate(el: Element, base: string, scope: ParentNode = el.ownerDocument): string | null {
  let peers: Element[];
  try {
    peers = Array.from(scope.querySelectorAll(base)).filter((p) => p !== el);
  } catch {
    return null;
  }
  const only = (css: string): boolean => {
    try {
      const found = scope.querySelectorAll(css);
      return found.length === 1 && found[0] === el;
    } catch {
      return false;
    }
  };
  if (!peers.length) return only(base) ? base : null;
  for (const a of DISAMBIGUATING_ATTRS) {
    const v = el.getAttribute(a);
    if (v === null) continue;
    const css = v && attrIsStable(v) ? `${base}[${a}="${escAttr(v)}"]` : `${base}[${a}]`;
    if (only(css)) return css;
  }
  const absent = new Set<string>();
  for (const p of peers) for (const n of p.getAttributeNames()) if (n.startsWith("data-") || DISAMBIGUATING_ATTRS.includes(n)) absent.add(n);
  for (const a of absent) {
    if (el.hasAttribute(a)) continue;
    const css = `${base}:not([${a}])`;
    if (only(css)) return css;
  }
  return null;
}

/** Ancla estable para acotar la búsqueda: id manual, data-testid o itemprop. */
function anchorOf(el: Element): string | null {
  if (isStableId(el.id)) return `#${escIdent(el.id)}`;
  const tag = tagOf(el);
  for (const a of STABLE_DATA_ATTRS) {
    const v = el.getAttribute(a);
    if (v && attrIsStable(v)) return `${tag}[${a}="${escAttr(v)}"]`;
  }
  return null;
}

/** Busca el selector más estable: propio, propio+atributo, o ancla de un ancestro + propio. Sin posiciones. */
function stableCss(el: Element): string | null {
  const doc = el.ownerDocument;
  for (const c of localCandidates(el)) if (isUnique(doc, c.css, el)) return c.css;
  for (const base of classVariants(el)) {
    const d = disambiguate(el, base);
    if (d) return d;
  }
  let anchorEl = el.parentElement;
  for (let depth = 0; anchorEl && depth < MAX_ANCHOR_DEPTH && tagOf(anchorEl) !== "html"; depth++, anchorEl = anchorEl.parentElement) {
    const anchor = anchorOf(anchorEl);
    if (!anchor) continue;
    for (const base of classVariants(el)) {
      const d = disambiguate(el, `${anchor} ${base}`, doc) ?? (isUnique(doc, `${anchor} ${base}`, el) ? `${anchor} ${base}` : null);
      if (d) return d;
    }
  }
  return null;
}

/** ¿El selector depende de posiciones (se rompe si la tienda agrega o quita un bloque)? */
export function isFragileSelector(css: string): boolean {
  return /:nth-(of-type|child|last-child|last-of-type)\(|:first-child|:last-child/.test(css);
}

/** Selector CSS único para `el` dentro de su documento. */
export function buildCssSelector(el: Element): string {
  const doc = el.ownerDocument;
  const stable = stableCss(el);
  if (stable) return stable;
  const segments: string[] = [];
  let cur: Element | null = el;
  while (cur && tagOf(cur) !== "html") {
    const best = localCandidates(cur)[0];
    const seg = best ? best.css : nthOfType(cur);
    segments.unshift(seg);
    const css = segments.join(" > ");
    if (isUnique(doc, css, el)) return css;
    if (best?.anchored) break;
    cur = cur.parentElement;
  }
  const fallback = fullNthPath(el);
  return isUnique(doc, fallback, el) ? fallback : segments.join(" > ");
}

/** Segundo selector independiente del principal (ruta con posiciones desde el ancla más cercana). */
export function buildAltCss(el: Element, primary: string): string {
  const doc = el.ownerDocument;
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && tagOf(cur) !== "html") {
    parts.unshift(nthOfType(cur));
    const prefix = cur !== el && isStableId(cur.id) ? `#${escIdent(cur.id)}` : "";
    if (prefix) {
      parts[0] = prefix;
    }
    const css = parts.join(" > ");
    if (prefix && isUnique(doc, css, el)) return css === primary ? "" : css;
    if (prefix) break;
    cur = cur.parentElement;
  }
  const full = fullNthPath(el);
  return full !== primary && isUnique(doc, full, el) ? full : "";
}

/** XPath absoluto con índices (único aunque cambien las clases). */
export function buildXPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur) {
    const tag = tagOf(cur);
    const parent: Element | null = cur.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const same = Array.from(parent.children).filter((c) => tagOf(c) === tag);
    parts.unshift(same.length === 1 ? tag : `${tag}[${same.indexOf(cur) + 1}]`);
    cur = parent;
  }
  return `/${parts.join("/")}`;
}

export function collapse(text: string | null | undefined, max = 300): string {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Texto visible (innerText si existe) o `content` para meta/itemprop. */
export function readElementValue(el: Element, attr: FieldSelector["attr"]): string {
  if (attr) return collapse(el.getAttribute(attr));
  const inner = (el as HTMLElement).innerText;
  return collapse(typeof inner === "string" ? inner : el.textContent);
}

/** Contenedor estable más cercano (id manual, microdata Product o <main>). */
function stableScope(el: Element): Element | null {
  const doc = el.ownerDocument;
  let cur = el.parentElement;
  while (cur && cur !== doc.body && cur !== doc.documentElement) {
    if (isStableId(cur.id) || cur.matches('[itemtype*="Product" i], main, [role="main"]')) return cur;
    cur = cur.parentElement;
  }
  return null;
}

/**
 * CSS único acotado al contenedor estable más cercano: si el sitio duplica el
 * bloque de precio en carruseles o variantes, el selector no salta a otro bloque.
 */
export function buildScopedCss(el: Element): string {
  const base = buildCssSelector(el);
  if (base.startsWith("#") || /^(html|body)\b/.test(base)) return base;
  const scope = stableScope(el);
  if (!scope) return base;
  const scopeCss = scope.id && isStableId(scope.id) ? `#${escIdent(scope.id)}` : tagOf(scope) === "main" ? "main" : null;
  if (!scopeCss) return base;
  const scoped = `${scopeCss} ${base}`;
  return isUnique(el.ownerDocument, scoped, el) ? scoped : base;
}

/** Construye el selector guardado para un elemento marcado por el usuario. */
export function buildFieldSelector(el: Element): FieldSelector {
  const hasContent = el.hasAttribute("content") && (tagOf(el) === "meta" || el.hasAttribute("itemprop"));
  const textual = collapse(el.textContent);
  const attr: FieldSelector["attr"] = hasContent && (tagOf(el) === "meta" || !textual) ? "content" : null;
  const css = buildScopedCss(el);
  const css2 = buildAltCss(el, css);
  return {
    css,
    xpath: buildXPath(el),
    sample: readElementValue(el, attr),
    attr,
    ...(css2 ? { css2 } : {}),
    ...(isFragileSelector(css) ? { fragile: true } : {}),
  };
}

export interface SelectorCheck {
  /** Cuántos elementos devuelve el selector principal. */
  count: number;
  /** Elemento resuelto (css → xpath → css2) o null. */
  el: Element | null;
  via: "css" | "xpath" | "css2" | null;
  /** Texto leído ahora. */
  value: string;
  /** El texto leído coincide con la muestra guardada. */
  matchesSample: boolean;
}

function queryAll(doc: Document, css: string): Element[] {
  try {
    return css ? Array.from(doc.querySelectorAll(css)) : [];
  } catch {
    return [];
  }
}

function byXpath(doc: Document, xpath: string): Element | null {
  try {
    if (!xpath) return null;
    return doc.evaluate(xpath, doc, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue as Element | null;
  } catch {
    return null;
  }
}

/** Resuelve un selector guardado con la cadena css → xpath → css2 y dice qué lee y si coincide con la muestra. */
export function checkSelector(doc: Document, sel: FieldSelector): SelectorCheck {
  const list = queryAll(doc, sel.css);
  const candidates: [SelectorCheck["via"], Element | null][] = [
    ["css", list[0] ?? null],
    ["xpath", byXpath(doc, sel.xpath)],
    ["css2", queryAll(doc, sel.css2 ?? "")[0] ?? null],
  ];
  for (const [via, el] of candidates) {
    if (!el) continue;
    const value = readElementValue(el, sel.attr);
    if (value || via === "css2") return { count: list.length, el, via, value, matchesSample: collapse(sel.sample) === value };
  }
  return { count: list.length, el: null, via: null, value: "", matchesSample: false };
}
