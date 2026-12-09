// Panel de captura de imágenes (Shadow DOM): elegir ítem de la wishlist y elegir imágenes
// de la página. Nunca envía formularios ni hace clic en la web: solo lee y marca.
import type { CaptureOutcome } from "@/background/imageUpload";
import { candidateForElement, collectImages, type ImageCandidate } from "@/shared/images";
import type { CollectionOption, ImageTarget, ApiResult } from "@/types";
import { initialSelection, isSelected, summarize, summaryText, toggle, type CaptureSelection } from "./captureFlow";

export const CAPTURE_HOST_ID = "hoard-capture-host";
const SEARCH_DEBOUNCE_MS = 250;
const BLOCKED_EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "auxclick", "dblclick", "contextmenu", "submit"];
const STYLES = `
  .hl{position:fixed;pointer-events:none;border:2px solid #d4a017;background:rgba(212,160,23,.18);z-index:2147483646;display:none}
  .panel{position:fixed;right:16px;top:16px;bottom:16px;width:360px;z-index:2147483647;background:#14110f;color:#f5ecd7;overflow:auto;
    font:14px/1.4 system-ui,sans-serif;border:1px solid #d4a017;border-radius:8px;padding:12px;box-shadow:0 4px 18px rgba(0,0,0,.5)}
  h1{font-size:14px;margin:0 0 6px;color:#d4a017}
  label{display:block;font-size:12px;color:#b8ad95;margin-top:6px}
  input[type=search],select{width:100%;box-sizing:border-box;padding:4px;margin:2px 0;font:inherit}
  ul{list-style:none;margin:6px 0;padding:0}
  .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
  .cand{border:1px solid #3a322b;border-radius:6px;padding:4px;font-size:11px;cursor:pointer;display:block;margin:0;color:#f5ecd7}
  .cand.on{border-color:#d4a017;background:#2a2420}
  .cand img{width:100%;height:90px;object-fit:contain;background:#000;display:block}
  .muted{color:#b8ad95;font-size:12px}.err{color:#ff8a80}.ok{color:#7bd88f}
  button{cursor:pointer;border:1px solid #d4a017;background:#2a2420;color:#f5ecd7;border-radius:4px;padding:4px 8px;font:inherit}
  button:disabled{opacity:.5;cursor:default}
  button.primary{background:#d4a017;color:#14110f}
  li>button{width:100%;text-align:left;margin-bottom:2px}
  :focus-visible{outline:2px solid #fff;outline-offset:2px}
  @media (prefers-reduced-motion:no-preference){.cand{transition:border-color .15s,background .15s}}
`;

export interface OverlayDeps {
  send: <T>(msg: object) => Promise<T>;
  doc: Document;
  pageUrl: string;
}

export interface CaptureOptions {
  preselect?: string[];
  hasPermission: boolean;
}

type Attrs = Record<string, string | boolean | ((e: Event) => void)>;

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") node.addEventListener(k.replace(/^on/, ""), v);
    else if (typeof v === "boolean") (node as unknown as Record<string, unknown>)[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

export class CaptureOverlay {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private highlight: HTMLElement;
  private target: ImageTarget | null = null;
  private selection: CaptureSelection;
  private cands: ImageCandidate[];
  private collections: CollectionOption[] = [];
  private query = "";
  private collectionId = "";
  private picking = false;
  private busy = false;
  private status = "";
  private statusIsError = false;
  private readonly listeners: [string, EventListener][] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private deps: OverlayDeps, private opts: CaptureOptions) {
    const { doc } = deps;
    doc.getElementById(CAPTURE_HOST_ID)?.remove();
    this.host = el(doc, "div", { id: CAPTURE_HOST_ID });
    this.shadow = this.host.attachShadow({ mode: "closed" });
    this.highlight = el(doc, "div", { class: "hl" });
    this.shadow.append(el(doc, "style"), this.highlight);
    (this.shadow.firstChild as HTMLStyleElement).textContent = STYLES;
    this.cands = collectImages(doc, deps.pageUrl);
    for (const u of opts.preselect ?? []) {
      if (!this.cands.some((c) => c.url === u)) this.cands.unshift({ url: u, width: 0, height: 0, kind: "img", alt: "" });
    }
    this.selection = initialSelection(opts.preselect);
    doc.documentElement.append(this.host);
    this.listen("keydown", ((e: KeyboardEvent) => e.key === "Escape" && this.close()) as EventListener);
    void this.loadCollections();
    void this.search();
    this.render();
  }

  close(): void {
    this.setPicking(false);
    this.listeners.splice(0).forEach(([t, f]) => window.removeEventListener(t, f, true));
    this.host.remove();
  }

  private listen(type: string, fn: EventListener): void {
    window.addEventListener(type, fn, true);
    this.listeners.push([type, fn]);
  }

  private own(e: Event): boolean {
    return e.composedPath().includes(this.host);
  }

  private setPicking(on: boolean): void {
    this.picking = on;
    this.highlight.style.display = "none";
    if (on) this.attachPicking();
    else this.detachPicking();
  }

  private pickers: [string, EventListener][] = [];

  private attachPicking(): void {
    const add = (type: string, fn: EventListener): void => {
      window.addEventListener(type, fn, true);
      this.pickers.push([type, fn]);
    };
    add("mousemove", ((e: MouseEvent) => this.onMove(e)) as EventListener);
    add("click", ((e: MouseEvent) => this.onClick(e)) as EventListener);
    BLOCKED_EVENTS.forEach((t) => add(t, (e) => !this.own(e) && (e.preventDefault(), e.stopPropagation())));
  }

  private detachPicking(): void {
    this.pickers.splice(0).forEach(([t, f]) => window.removeEventListener(t, f, true));
  }

  private onMove(e: MouseEvent): void {
    if (this.own(e)) return;
    const c = candidateForElement(this.cands, e.target as Element | null);
    if (!c?.el) return void (this.highlight.style.display = "none");
    const r = c.el.getBoundingClientRect();
    Object.assign(this.highlight.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  }

  private onClick(e: MouseEvent): void {
    if (this.own(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    const c = candidateForElement(this.cands, e.target as Element | null);
    if (c) {
      this.selection = toggle(this.selection, c.url);
      this.render();
    }
  }

  private async loadCollections(): Promise<void> {
    const r = await this.deps.send<ApiResult<CollectionOption[]>>({ type: "imageCollections" });
    if (r.ok) {
      this.collections = r.data;
      this.render();
    }
  }

  private results: ImageTarget[] = [];

  private async search(): Promise<void> {
    const r = await this.deps.send<ApiResult<ImageTarget[]>>({ type: "imageTargets", q: this.query, collectionId: this.collectionId });
    if (!r.ok) this.say("No se pudo cargar la wishlist: revisá la vinculación en el popup.", true);
    else this.results = r.data;
    this.render();
  }

  private say(text: string, isError = false): void {
    this.status = text;
    this.statusIsError = isError;
  }

  private async send(): Promise<void> {
    if (!this.target || this.busy || !this.selection.urls.length) return;
    this.busy = true;
    const outcomes: CaptureOutcome[] = [];
    for (const [i, url] of this.selection.urls.entries()) {
      this.say(`Enviando ${i + 1} de ${this.selection.urls.length}…`);
      this.render();
      const r = await this.deps.send<CaptureOutcome>({ type: "uploadImage", itemId: this.target.id, url, pageUrl: this.deps.pageUrl });
      outcomes.push(r);
    }
    const summary = summarize(outcomes);
    const firstError = outcomes.find((o) => !o.ok && o.kind !== "duplicate");
    this.say(`${summaryText(summary)}.${firstError && !firstError.ok ? ` ${firstError.error}` : ""}`, summary.failed > 0);
    if (!summary.failed) this.selection = initialSelection();
    this.busy = false;
    this.render();
  }

  render(): void {
    const focusedKey = (this.shadow.activeElement as HTMLElement | null)?.dataset?.key;
    this.shadow.querySelector(".panel")?.remove();
    const { doc } = this.deps;
    const panel = el(doc, "div", { class: "panel", role: "dialog", "aria-label": "Enviar imagen a HOARD" });
    panel.append(el(doc, "h1", {}, this.target ? `Destino: ${this.target.title}` : "Enviar imagen a HOARD"));
    if (!this.opts.hasPermission) {
      panel.append(el(doc, "p", { class: "muted", role: "note" }, "Falta el permiso de sitios: abrí el popup y pulsá «Permitir descarga de imágenes»."));
    }
    panel.append(this.target ? this.imagesStep() : this.targetStep());
    panel.append(el(doc, "div", { role: "status", "aria-live": "polite", class: this.statusIsError ? "err" : "ok" }, this.status));
    this.shadow.append(panel);
    const keep = focusedKey ? ([...panel.querySelectorAll<HTMLElement>("[data-key]")].find((n) => n.dataset.key === focusedKey) ?? null) : null;
    const q = panel.querySelector("#q") as HTMLInputElement | null;
    (keep ?? q)?.focus();
    if (!keep) q?.setSelectionRange(q.value.length, q.value.length);
  }

  private targetStep(): HTMLElement {
    const { doc } = this.deps;
    const box = el(doc, "section");
    const q = el(doc, "input", { id: "q", "data-key": "q", type: "search", autocomplete: "off", placeholder: "Buscar en la wishlist…" });
    q.value = this.query;
    q.addEventListener("input", () => {
      this.query = q.value;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.search(), SEARCH_DEBOUNCE_MS);
    });
    const sel = el(doc, "select", { id: "col", "data-key": "col" });
    sel.append(new Option("Todas las colecciones", ""), ...this.collections.map((c) => new Option(c.name, c.id)));
    sel.value = this.collectionId;
    sel.addEventListener("change", () => {
      this.collectionId = sel.value;
      void this.search();
    });
    const list = el(doc, "ul", { "aria-label": "Ítems de la wishlist" });
    for (const t of this.results) {
      const pending = t.pending_images ? ` · ${t.pending_images} sin clasificar` : "";
      const b = el(doc, "button", { type: "button", onclick: () => { this.target = t; this.render(); } }, `${t.title}${pending}`);
      list.append(el(doc, "li", {}, b));
    }
    if (!this.results.length) list.append(el(doc, "li", { class: "muted" }, "Sin resultados."));
    box.append(el(doc, "label", { for: "q" }, "Ítem de la wishlist"), q, el(doc, "label", { for: "col" }, "Colección"), sel, list, this.closeRow());
    return box;
  }

  private imagesStep(): HTMLElement {
    const { doc } = this.deps;
    const box = el(doc, "section");
    const pick = el(doc, "input", { id: "pick", type: "checkbox", "data-key": "pick" });
    pick.checked = this.picking;
    pick.addEventListener("change", () => this.setPicking(pick.checked));
    const grid = el(doc, "ul", { class: "grid", "aria-label": "Imágenes de la página" });
    for (const c of this.cands) grid.append(this.candidateItem(c));
    if (!this.cands.length) grid.append(el(doc, "li", { class: "muted" }, "No se detectaron imágenes en esta página."));
    const n = this.selection.urls.length;
    const send = el(doc, "button", { type: "button", class: "primary", disabled: this.busy || n === 0, onclick: () => void this.send() }, `Enviar (${n})`);
    const change = el(doc, "button", { type: "button", disabled: this.busy, onclick: () => { this.target = null; this.render(); } }, "Cambiar ítem");
    box.append(el(doc, "label", { for: "pick" }, "Elegir haciendo clic en la página"), pick, grid, el(doc, "div", { class: "row" }, send, change, this.closeButton()));
    return box;
  }

  private candidateItem(c: ImageCandidate): HTMLElement {
    const { doc } = this.deps;
    const on = isSelected(this.selection, c.url);
    const cb = el(doc, "input", { type: "checkbox", "data-key": c.url, "aria-label": `Elegir imagen ${c.alt || c.url.slice(0, 60)}` });
    cb.checked = on;
    cb.addEventListener("change", () => {
      this.selection = toggle(this.selection, c.url);
      this.render();
    });
    const dims = c.width && c.height ? `${c.width}×${c.height}` : c.width ? `${c.width}px` : "tamaño desconocido";
    const img = el(doc, "img", { src: c.url, alt: c.alt, loading: "lazy" });
    return el(doc, "li", {}, el(doc, "label", { class: on ? "cand on" : "cand" }, cb, img, `${dims} · ${c.kind}`));
  }

  private closeButton(): HTMLButtonElement {
    return el(this.deps.doc, "button", { type: "button", onclick: () => this.close() }, "Cerrar (Esc)");
  }

  private closeRow(): HTMLElement {
    return el(this.deps.doc, "div", { class: "row" }, this.closeButton());
  }
}
