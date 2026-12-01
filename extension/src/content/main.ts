// Content script de selección (se inyecta a pedido, no corre en todas las webs).
// Overlay en Shadow DOM. Modo solo lectura: durante la selección se bloquean
// los eventos de la página y nunca se hace clic ni se envía nada a la web.
import { registerCapture } from "./captureEntry";
import { buildFieldSelector } from "@/shared/selector";
import { suggestFields, type Suggestions } from "@/shared/suggest";
import type { FieldName } from "@/types";
import {
  canSkip,
  capture,
  confirm,
  currentStep,
  initialFlow,
  isDone,
  retry,
  skip,
  STEP_PROMPTS,
  type PickFlow,
} from "./pickFlow";

declare global {
  interface Window {
    __hoardPriceWatchLoaded?: boolean;
  }
}

const HOST_ID = "hoard-pricewatch-host";
const BLOCKED_EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "auxclick", "dblclick", "contextmenu", "submit"];
const STYLES = `
  .hl{position:fixed;pointer-events:none;border:2px solid #d4a017;background:rgba(212,160,23,.18);z-index:2147483646;display:none}
  .panel{position:fixed;right:16px;bottom:16px;width:320px;z-index:2147483647;background:#14110f;color:#f5ecd7;
    font:14px/1.4 system-ui,sans-serif;border:1px solid #d4a017;border-radius:8px;padding:12px;box-shadow:0 4px 18px rgba(0,0,0,.5)}
  .panel h1{font-size:14px;margin:0 0 6px;color:#d4a017}
  .sample{margin:6px 0;padding:6px;background:#2a2420;border-radius:4px;word-break:break-word;max-height:80px;overflow:auto}
  .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  button{cursor:pointer;border:1px solid #d4a017;background:#2a2420;color:#f5ecd7;border-radius:4px;padding:4px 8px;font:inherit}
  button:focus-visible{outline:2px solid #fff;outline-offset:2px}
  button.primary{background:#d4a017;color:#14110f}
`;

let flow: PickFlow = initialFlow();
let suggestions: Suggestions = {};
let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let highlight: HTMLElement | null = null;
let title = "";
/** Modo edición: campo único de un watch existente (se guarda directo, sin alta pendiente). */
let editField: FieldName | null = null;

function isOwnEvent(e: Event): boolean {
  return e.composedPath().includes(host as EventTarget);
}

function onMove(e: MouseEvent): void {
  if (isOwnEvent(e) || !highlight || flow.candidate) return;
  const el = e.target as Element | null;
  if (!el || !el.getBoundingClientRect) return;
  const r = el.getBoundingClientRect();
  Object.assign(highlight.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}

function swallow(e: Event): void {
  if (isOwnEvent(e)) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

function onClick(e: MouseEvent): void {
  if (isOwnEvent(e)) return;
  swallow(e);
  const el = e.target as Element | null;
  if (!el || flow.candidate || isDone(flow)) return;
  flow = capture(flow, buildFieldSelector(el));
  render();
}

function onKey(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    e.preventDefault();
    cancel();
  }
}

function button(label: string, onClickFn: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (primary) b.className = "primary";
  b.addEventListener("click", onClickFn);
  return b;
}

function useSuggestion(step: FieldName): void {
  const s = suggestions[step as "name" | "price"];
  if (!s) return;
  flow = capture(flow, buildFieldSelector(s.el));
  render();
}

function render(): void {
  if (!shadow) return;
  shadow.querySelector(".panel")?.remove();
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "HOARD Price Watch");
  const h = document.createElement("h1");
  h.textContent = editField ? `Editar ${editField}: ${title}` : `Vigilar: ${title}`;
  panel.append(h);
  const step = currentStep(flow);
  const msg = document.createElement("div");
  msg.setAttribute("aria-live", "polite");
  msg.textContent = step
    ? editField ? `Marcá el elemento de ${step} en la página` : STEP_PROMPTS[step]
    : editField ? "Listo. Selector guardado: el watch se vuelve a leer ahora." : "Listo. Abrí el popup de la extensión para confirmar y guardar.";
  panel.append(msg);
  const row = document.createElement("div");
  row.className = "row";
  if (flow.candidate) {
    const sample = document.createElement("div");
    sample.className = "sample";
    sample.textContent = `Leído: ${flow.candidate.sample || "(vacío)"}`;
    panel.append(sample);
    row.append(button("Confirmar", () => advance(confirm(flow)), true), button("Repetir", () => { flow = retry(flow); render(); }));
  } else if (step) {
    const sug = suggestions[step as "name" | "price"];
    if (sug) row.append(button(`Usar sugerencia: ${sug.sample.slice(0, 24)}`, () => useSuggestion(step)));
    if (canSkip(flow)) row.append(button("Omitir (sin stock)", () => advance(skip(flow))));
  }
  row.append(button("Cancelar (Esc)", cancel));
  panel.append(row);
  shadow.append(panel);
}

function advance(next: PickFlow): void {
  flow = next;
  if (isDone(flow)) {
    const picked = editField ? flow.selectors[editField] : null;
    void chrome.runtime.sendMessage(
      editField && picked ? { type: "editPickDone", field: editField, selector: picked } : { type: "pickDone", selectors: flow.selectors },
    );
    render();
    teardownListeners();
    return;
  }
  render();
}

const LISTENERS: [string, EventListener][] = [];

function setupListeners(): void {
  const add = (type: string, fn: EventListener): void => {
    window.addEventListener(type, fn, true);
    LISTENERS.push([type, fn]);
  };
  add("mousemove", onMove as EventListener);
  add("click", onClick as EventListener);
  add("keydown", onKey as EventListener);
  BLOCKED_EVENTS.forEach((t) => add(t, swallow));
}

function teardownListeners(): void {
  LISTENERS.splice(0).forEach(([type, fn]) => window.removeEventListener(type, fn, true));
  if (highlight) highlight.style.display = "none";
}

function cancel(): void {
  teardownListeners();
  host?.remove();
  host = shadow = highlight = null;
  void chrome.runtime.sendMessage({ type: "pickCancel" });
}

function start(itemTitle: string, field?: FieldName): void {
  host?.remove();
  teardownListeners();
  title = itemTitle;
  editField = field ?? null;
  flow = initialFlow(field);
  suggestions = suggestFields(document);
  host = document.createElement("div");
  host.id = HOST_ID;
  shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = STYLES;
  highlight = document.createElement("div");
  highlight.className = "hl";
  shadow.append(style, highlight);
  document.documentElement.append(host);
  setupListeners();
  render();
}

if (!window.__hoardPriceWatchLoaded) {
  window.__hoardPriceWatchLoaded = true;
  registerCapture();
  chrome.runtime.onMessage.addListener((msg: { type?: string; title?: string; field?: FieldName }, sender) => {
    if (sender.id === chrome.runtime.id && msg?.type === "startPick") start(msg.title ?? "", msg.field);
  });
}
