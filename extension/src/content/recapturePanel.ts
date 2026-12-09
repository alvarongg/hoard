// Panel flotante de recaptura (Shadow DOM abierto). Persistente: NO se cierra al hacer clic en la página.
// Lista los campos del watch (nombre, precio, moneda, stock, extras), cada uno con su selector actual,
// el valor que lee ahora, y acciones Elegir elemento / Probar / Restablecer. Guardar persiste con la
// configuración versionada del watch (PUT) y muestra el resultado real de la relectura.
import { cleanWatchUrl } from "@/shared/adapters";
import { describeTest } from "@/shared/describeTest";
import { t, type MessageKey } from "@/shared/i18n";
import { applyDrafts, describeElement, extraKeyOf, fieldStatus, selectorOf } from "@/shared/recapture";
import { buildFieldSelector, checkSelector, isFragileSelector } from "@/shared/selector";
import { CURRENCY_CHOICES } from "@/shared/watchEdit";
import { RECAPTURE_STYLES } from "./recaptureStyles";
import { childOf, parentOf, startPicker } from "./recapturePicker";
import type { TestReadResult } from "@/background/testRead";
import type { FieldSelector, NumberFormat, PreviewResponse, RecaptureInit } from "@/types";

export const PANEL_HOST_ID = "hoard-recapture-host";
const DRAFT_PREFIX = "recaptureDraft:";
const MOVE_STEP_PX = 24;

export interface PanelEnv {
  send<T>(msg: object): Promise<T>;
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

interface Candidate {
  el: Element;
  sel: FieldSelector;
}

interface StoredDraft {
  drafts: Record<string, FieldSelector>;
  currency: string;
  numberFormat: NumberFormat;
  stockRegex: string;
  minimized: boolean;
  pos: { x: number; y: number } | null;
}

export interface PanelHandle {
  root: ShadowRoot;
  close(): void;
}

type Child = Node | string | null | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (typeof v === "boolean") (node as unknown as Record<string, boolean>)[k] = v;
    else node.setAttribute(k, v);
  }
  for (const kid of kids) if (kid) node.append(kid);
  return node;
}

export async function openRecapturePanel(init: RecaptureInit, env: PanelEnv): Promise<PanelHandle> {
  document.getElementById(PANEL_HOST_ID)?.remove();
  const stored = ((await env.get(DRAFT_PREFIX + init.watchId)) as StoredDraft | undefined) ?? undefined;
  const st = {
    drafts: { ...(stored?.drafts ?? {}) } as Record<string, FieldSelector>,
    currency: stored?.currency ?? init.currencyOverride,
    numberFormat: stored?.numberFormat ?? init.numberFormat,
    stockRegex: stored?.stockRegex ?? init.stockRegex,
    minimized: stored?.minimized ?? false,
    pos: stored?.pos ?? null,
    /** Guardar la URL de esta pestaña en el watch (por defecto solo si se abrió con una URL editada). */
    useTabUrl: init.url !== init.savedUrl,
    picking: null as string | null,
    cand: null as Candidate | null,
    hover: null as Element | null,
    message: "",
    messageIsError: false,
    result: null as string[] | null,
    busy: false,
    previews: {} as Record<string, string>,
  };
  let selectors = init.selectors;
  let stopPicker: (() => void) | null = null;
  let focusKey: string | null = null;

  const host = document.createElement("div");
  host.id = PANEL_HOST_ID;
  const root = host.attachShadow({ mode: "open" }); // abierto: solo estilos y DOM propios; los datos no salen de la página
  document.documentElement.append(host);

  const persist = (): void => {
    const data: StoredDraft = { drafts: st.drafts, currency: st.currency, numberFormat: st.numberFormat, stockRegex: st.stockRegex, minimized: st.minimized, pos: st.pos };
    void env.set(DRAFT_PREFIX + init.watchId, data);
  };
  const say = (text: string, isError = false): void => {
    st.message = text;
    st.messageIsError = isError;
  };

  const currentSelector = (id: string): FieldSelector | undefined => st.drafts[id] ?? selectorOf(selectors, id);
  const readField = (id: string): { value: string; via: string | null; count: number; sel: FieldSelector | undefined } => {
    const sel = currentSelector(id);
    if (!sel) return { value: "", via: null, count: 0, sel };
    const c = checkSelector(document, sel);
    return { value: c.value, via: c.via, count: c.count, sel };
  };
  const fieldLabel = (id: string): string => {
    const key = extraKeyOf(id);
    return key ? t("field.extra", { key }) : t(`field.${id}` as MessageKey);
  };

  async function refreshPreview(): Promise<void> {
    const price = readField("price").value;
    const stock = readField("stock").value;
    const body = {
      price_text: price || null,
      stock_text: stock || null,
      currency_hint: null,
      currency_override: st.currency || null,
      number_format: st.numberFormat,
      stock_pattern: st.stockRegex.trim() ? { ...(selectors.stock_pattern ?? {}), regex: st.stockRegex.trim() } : (selectors.stock_pattern ?? null),
    };
    const res = await env.send<{ ok: boolean; data?: PreviewResponse }>({ type: "recapturePreview", body }).catch(() => null);
    if (!res?.ok || !res.data) return;
    const p = res.data;
    st.previews.price = p.price === null ? t("cannotInterpret") : `${p.price} ${p.currency ?? "?"}`;
    st.previews.stock = `${p.stock.status}${p.stock.quantity !== null ? ` (${p.stock.quantity})` : ""}`;
    render();
  }

  // ---------- selección ----------
  function highlightRect(el: Element | null): void {
    const box = root.querySelector<HTMLElement>(".hl");
    if (!box) return;
    if (!el) {
      box.style.display = "none";
      return;
    }
    const r = el.getBoundingClientRect();
    const label = describeElement(el.localName, el.id, Array.from(el.classList), r.width, r.height);
    Object.assign(box.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const tag = box.querySelector(".tag");
    if (tag) tag.textContent = label;
  }

  function beginPick(id: string): void {
    endPick();
    st.picking = id;
    st.cand = null;
    st.result = null;
    say(t("picking"));
    stopPicker = startPicker(window, {
      isOwn: (e) => e.composedPath().includes(host),
      hasCandidate: () => st.cand !== null,
      onHover: (el) => highlightRect(el),
      onPick: (el) => setCandidate(el),
      onCancel: () => {
        endPick();
        say("");
        render();
      },
    });
    render();
  }

  function endPick(): void {
    stopPicker?.();
    stopPicker = null;
    st.picking = null;
    st.cand = null;
    highlightRect(null);
  }

  function setCandidate(el: Element): void {
    st.cand = { el, sel: buildFieldSelector(el) };
    highlightRect(el);
    render();
  }

  const climbStack: Element[] = [];
  function climb(): void {
    if (!st.cand) return;
    const p = parentOf(st.cand.el, document);
    if (!p) return;
    climbStack.push(st.cand.el);
    setCandidate(p);
  }
  function descend(): void {
    if (!st.cand) return;
    const next = climbStack.pop() ?? childOf(st.cand.el);
    if (next) setCandidate(next);
  }
  function acceptCandidate(): void {
    if (!st.picking || !st.cand) return;
    st.drafts[st.picking] = st.cand.sel;
    focusKey = `pick:${st.picking}`;
    climbStack.length = 0;
    endPick();
    say("");
    persist();
    render();
    void refreshPreview();
  }

  // ---------- acciones ----------
  async function save(): Promise<void> {
    st.busy = true;
    st.result = null;
    say(t("saving"));
    render();
    const res = await env
      .send<{ ok: boolean; nothing?: boolean; error?: string; test?: TestReadResult | { ok: false; error: string } }>({
        type: "recaptureSave",
        watchId: init.watchId,
        drafts: st.drafts,
        currency: st.currency,
        numberFormat: st.numberFormat,
        stockRegex: st.stockRegex,
        ...(st.useTabUrl ? { url: cleanWatchUrl(location.href) } : {}),
      })
      .catch((e: unknown) => ({ ok: false as const, error: String(e), nothing: false, test: undefined }));
    st.busy = false;
    if (res.nothing) say(t("noChanges"));
    else if (!res.ok) say(t("errSave", { error: res.error ?? "" }), true);
    else {
      selectors = applyDrafts(selectors, st.drafts);
      st.drafts = {};
      say(t("saved"));
      if (res.test) st.result = describeTest(res.test);
      await env.remove(DRAFT_PREFIX + init.watchId);
    }
    render();
  }

  function close(): void {
    endPick();
    stopMove?.();
    host.remove();
  }

  async function cancel(): Promise<void> {
    await env.remove(DRAFT_PREFIX + init.watchId);
    await env.send({ type: "recaptureClose" }).catch(() => undefined);
    close();
  }

  // ---------- movimiento ----------
  let stopMove: (() => void) | null = null;
  function movePanelTo(x: number, y: number): void {
    const w = Math.min(400, window.innerWidth - 16);
    st.pos = { x: Math.max(8, Math.min(x, window.innerWidth - w - 8)), y: Math.max(8, Math.min(y, window.innerHeight - 48)) };
    applyPosition();
  }
  function applyPosition(): void {
    const panel = root.querySelector<HTMLElement>(".panel");
    if (!panel) return;
    if (st.pos) Object.assign(panel.style, { left: `${st.pos.x}px`, top: `${st.pos.y}px`, right: "auto", bottom: "auto" });
    else Object.assign(panel.style, { right: "16px", bottom: "16px" });
  }
  function startDrag(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest("button")) return;
    const panel = root.querySelector<HTMLElement>(".panel");
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const move = (ev: PointerEvent): void => movePanelTo(ev.clientX - dx, ev.clientY - dy);
    const up = (): void => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      stopMove = null;
      persist();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    stopMove = up;
  }
  function onHeaderKey(e: KeyboardEvent): void {
    const panel = root.querySelector<HTMLElement>(".panel");
    if (!panel || (e.target as HTMLElement).closest("button")) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-MOVE_STEP_PX, 0], ArrowRight: [MOVE_STEP_PX, 0], ArrowUp: [0, -MOVE_STEP_PX], ArrowDown: [0, MOVE_STEP_PX] };
    const d = arrows[e.key];
    if (!d) return;
    e.preventDefault();
    const r = panel.getBoundingClientRect();
    movePanelTo(r.left + d[0], r.top + d[1]);
    persist();
  }

  // ---------- render ----------
  function statusBadge(id: string, read: { value: string; sel: FieldSelector | undefined }): HTMLElement {
    const draft = Boolean(st.drafts[id]);
    const s = draft ? "draft" : fieldStatus(Boolean(read.sel), read.value);
    const glyph = { ok: "✔", unset: "⚠", broken: "✖", draft: "●" }[s];
    return h("span", { class: `st ${s}` }, `${glyph} ${t(`status.${s}` as MessageKey)}`);
  }

  function fieldRow(id: string): HTMLElement {
    const read = readField(id);
    const row = h("section", { class: "field", "aria-label": fieldLabel(id) });
    row.append(h("div", { class: "fh" }, h("span", { class: "fn" }, fieldLabel(id)), statusBadge(id, read)));
    if (read.sel) {
      row.append(h("div", { class: "val" }, `${t("selector")}: `, h("code", {}, read.sel.css || read.sel.xpath)));
      if (read.sel.fragile || isFragileSelector(read.sel.css)) row.append(h("div", { class: "warn", role: "note" }, `⚠ ${t("fragile")}`));
    }
    const shown = read.value || (read.sel ? t("readNothing") : "");
    if (shown) {
      const interp = st.previews[id as "price" | "stock"];
      const via = read.via && read.via !== "css" ? ` · ${t("via", { via: read.via })}` : "";
      row.append(h("div", { class: "val" }, `${t("read")}: `, h("b", {}, shown), interp && read.value ? ` → ${interp}` : "", via));
    }
    const actions = h("div", { class: "row" });
    actions.append(h("button", { type: "button", "data-k": `pick:${id}`, onclick: () => beginPick(id), disabled: st.busy }, t("pick")));
    actions.append(h("button", { type: "button", onclick: () => void refreshPreview().then(render), disabled: !read.sel }, t("test")));
    actions.append(h("button", { type: "button", onclick: () => { delete st.drafts[id]; persist(); render(); void refreshPreview(); }, disabled: !st.drafts[id] }, t("reset")));
    row.append(actions);
    if (st.picking === id) row.append(candidateBox());
    return row;
  }

  function candidateBox(): HTMLElement {
    const box = h("div", { class: "cand", role: "group", "aria-label": t("pick") });
    box.append(h("div", { role: "status", "aria-live": "polite" }, t("picking")));
    if (!st.cand) return box;
    const r = st.cand.el.getBoundingClientRect();
    box.append(h("div", { class: "val" }, t("candidate", { label: describeElement(st.cand.el.localName, st.cand.el.id, Array.from(st.cand.el.classList), r.width, r.height) })));
    box.append(h("div", { class: "val" }, `${t("read")}: `, h("b", {}, st.cand.sel.sample || t("readNothing"))));
    box.append(h("div", { class: "val" }, `${t("selector")}: `, h("code", {}, st.cand.sel.css)));
    if (st.cand.sel.fragile) box.append(h("div", { class: "warn", role: "note" }, `⚠ ${t("fragile")}`));
    const row = h("div", { class: "row" });
    row.append(h("button", { type: "button", class: "ico", "aria-label": t("up"), title: t("up"), "data-k": "up", onclick: climb }, "▲"));
    row.append(h("button", { type: "button", class: "ico", "aria-label": t("down"), title: t("down"), "data-k": "down", onclick: descend }, "▼"));
    row.append(h("button", { type: "button", class: "primary", "data-k": "use", onclick: acceptCandidate }, t("useThis")));
    row.append(h("button", { type: "button", onclick: () => { st.cand = null; climbStack.length = 0; highlightRect(null); render(); } }, t("pickOther")));
    box.append(row);
    return box;
  }

  function currencyRow(): HTMLElement {
    const row = h("section", { class: "field", "aria-label": t("field.currency") });
    row.append(h("div", { class: "fh" }, h("span", { class: "fn" }, t("field.currency"))));
    const cur = h("select", { "data-k": "currency", "aria-label": t("currency"), onchange: (e) => { st.currency = (e.target as HTMLSelectElement).value; persist(); void refreshPreview(); } });
    for (const c of CURRENCY_CHOICES) cur.append(new Option(c || t("currencyAuto"), c, false, c === st.currency));
    const fmt = h("select", { "data-k": "format", "aria-label": t("numberFormat"), onchange: (e) => { st.numberFormat = (e.target as HTMLSelectElement).value as NumberFormat; persist(); void refreshPreview(); } });
    for (const [v, k] of [["auto", "formatAuto"], ["eu", "formatEu"], ["us", "formatUs"]] as [NumberFormat, MessageKey][]) fmt.append(new Option(t(k), v, false, v === st.numberFormat));
    row.append(h("div", { class: "row" }, cur, fmt));
    if (st.previews.price) row.append(h("div", { class: "val" }, t("interprets", { value: st.previews.price })));
    return row;
  }

  function stockRegexRow(): HTMLElement {
    const input = h("input", { type: "text", "data-k": "regex", value: st.stockRegex, placeholder: "Restan (?<qty>\\d+)", oninput: (e) => { st.stockRegex = (e.target as HTMLInputElement).value; persist(); } });
    return h("label", {}, t("stockRegex"), input);
  }

  let entering = true; // la animación de entrada corre solo la primera vez (no en cada re-render)
  function render(): void {
    const active = root.activeElement as HTMLElement | null;
    focusKey = focusKey ?? active?.getAttribute("data-k") ?? (active?.classList.contains("hdr") ? "hdr" : null);
    root.replaceChildren(h("style", {}, RECAPTURE_STYLES), h("div", { class: "hl", "aria-hidden": "true" }, h("span", { class: "tag" })));
    if (st.cand) highlightRect(st.cand.el);
    const panel = h("div", { class: entering ? "panel enter" : "panel", role: "dialog", "aria-label": t("title") });
    const hdr = h("div", { class: "hdr", tabindex: "0", title: t("move"), "aria-label": `${t("title")} — ${t("move")}`, "data-k": "hdr", onpointerdown: (e) => startDrag(e as PointerEvent), onkeydown: (e) => onHeaderKey(e as KeyboardEvent) });
    hdr.append(h("h1", {}, t("title")));
    hdr.append(h("button", { type: "button", "data-k": "min", "aria-expanded": String(!st.minimized), "aria-label": st.minimized ? t("restore") : t("minimize"), title: st.minimized ? t("restore") : t("minimize"), onclick: () => { st.minimized = !st.minimized; focusKey = "min"; persist(); render(); } }, st.minimized ? "▢" : "–"));
    hdr.append(h("button", { type: "button", "data-k": "close", "aria-label": t("close"), title: t("close"), onclick: () => void cancel() }, "✕"));
    panel.append(hdr);
    if (!st.minimized) {
      const body = h("div", { class: "body" });
      body.append(h("div", { class: "meta" }, t("watchFor", { label: init.label })), h("div", { class: "meta" }, t("pageUrl", { url: init.savedUrl })));
      const here = cleanWatchUrl(location.href);
      if (here !== init.savedUrl) {
        body.append(h("label", {}, h("input", { type: "checkbox", "data-k": "usetab", checked: st.useTabUrl, onchange: (e) => { st.useTabUrl = (e.target as HTMLInputElement).checked; } }), ` ${t("useCurrentUrl", { url: here.slice(0, 90) })}`));
      }
      for (const id of init.fields) {
        body.append(fieldRow(id));
        if (id === "price") body.append(currencyRow());
        if (id === "stock") body.append(stockRegexRow());
      }
      panel.append(body);
      const foot = h("div", { class: "foot" });
      foot.append(h("div", { class: "row" },
        h("button", { type: "button", class: "primary", "data-k": "save", onclick: () => void save(), disabled: st.busy }, t("save")),
        h("button", { type: "button", "data-k": "cancel", onclick: () => void cancel() }, t("cancel"))));
      foot.append(h("div", { class: `msg ${st.messageIsError ? "err" : ""}`, role: "status", "aria-live": "polite" }, st.message));
      if (st.result) foot.append(h("div", { class: "result" }, h("b", {}, t("rereadTitle")), ...st.result.map((l) => h("div", {}, l))));
      panel.append(foot);
    }
    root.append(panel);
    entering = false;
    applyPosition();
    if (focusKey) root.querySelector<HTMLElement>(`[data-k="${focusKey}"]`)?.focus();
    focusKey = null;
  }

  // El panel arranca directo en el modo elegir elemento si se pidió un campo.
  render();
  void refreshPreview();
  if (init.field && init.fields.includes(init.field)) beginPick(init.field);
  return { root, close };
}

export function chromeEnv(): PanelEnv {
  return {
    send: <T,>(msg: object) => chrome.runtime.sendMessage(msg) as Promise<T>,
    get: async (key) => (await chrome.storage.local.get(key))[key],
    set: (key, value) => chrome.storage.local.set({ [key]: value }),
    remove: (key) => chrome.storage.local.remove(key),
  };
}
