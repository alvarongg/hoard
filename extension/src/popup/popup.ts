// Popup: estado, alta de watches y confirmación del alta pendiente.
import { describeApiError } from "@/background/client";
import type { ApiResult, PendingWatch, PingResponse, Watch, WishlistOption } from "@/types";

const SEARCH_DEBOUNCE_MS = 250;
const INTERVAL_OPTIONS: [number, string][] = [[60, "Cada hora"], [180, "Cada 3 h"], [360, "Cada 6 h"], [720, "Cada 12 h"], [1440, "Cada día"]];
const CURRENCIES = ["", "ARS", "USD", "EUR"];

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const send = <T>(msg: object): Promise<T> => chrome.runtime.sendMessage(msg) as Promise<T>;

function say(text: string, isError = false): void {
  const el = $("msg");
  el.textContent = text;
  el.className = isError ? "err" : "muted";
}

async function refreshStatus(): Promise<void> {
  const st = await send<{ linked: boolean; paused: boolean }>({ type: "status" });
  $("pause").textContent = st.paused ? "Reanudar" : "Pausar";
  $("pause").setAttribute("aria-pressed", String(st.paused));
  if (!st.linked) {
    $("status").textContent = "No vinculada. Abrí Opciones para vincular.";
    return;
  }
  const ping = await send<ApiResult<PingResponse>>({ type: "ping" });
  $("status").textContent = ping.ok ? `Conectada como ${ping.data.user}${st.paused ? " (en pausa)" : ""}` : describeApiError(ping);
}

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}

function renderResults(items: WishlistOption[], url: string, tabId: number): void {
  const ul = $("results");
  ul.replaceChildren();
  for (const it of items) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = it.max_price ? `${it.title} (máx ${it.max_price} ${it.currency ?? ""})` : it.title;
    b.addEventListener("click", () => void begin(it, url, tabId));
    li.append(b);
    ul.append(li);
  }
  if (!items.length) ul.textContent = "Sin resultados.";
}

async function begin(item: WishlistOption, url: string, tabId: number): Promise<void> {
  const r = await send<{ ok: boolean; error?: string }>({ type: "beginWatch", tabId, url, itemId: item.id, title: item.title });
  if (!r.ok) return say(r.error ?? "No se pudo iniciar.", true);
  window.close();
}

async function openPicker(): Promise<void> {
  const tab = await activeTab();
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) return say("Abrí una página http(s) para vigilarla.", true);
  $("picker").hidden = false;
  const run = async (): Promise<void> => {
    const res = await send<ApiResult<WishlistOption[]>>({ type: "wishlist", q: ($("q") as HTMLInputElement).value.trim() });
    if (!res.ok) return say(describeApiError(res), true);
    renderResults(res.data, tab.url as string, tab.id as number);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  $("q").addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), SEARCH_DEBOUNCE_MS);
  });
  $("q").focus();
  await run();
}

function select(id: string, options: [string | number, string][]): HTMLSelectElement {
  const s = document.createElement("select");
  s.id = id;
  for (const [value, label] of options) s.append(new Option(label, String(value)));
  return s;
}

async function savePending(p: PendingWatch, interval: number, currency: string): Promise<void> {
  // Permiso de host: debe pedirse dentro del gesto del usuario (este click).
  const granted = await chrome.permissions.request({ origins: [`${new URL(p.url).origin}/*`] });
  if (!granted) return say("Sin permiso para ese sitio no se puede revisar en segundo plano.", true);
  const r = await send<{ ok: boolean; error?: string }>({ type: "savePending", interval, currency: currency || null });
  if (!r.ok) return say(r.error ?? "No se pudo guardar.", true);
  say("Guardado. La web se revisará periódicamente.");
  $("pending").hidden = true;
}

async function renderPending(): Promise<void> {
  const p = await send<PendingWatch | null>({ type: "getPending" });
  const box = $("pending");
  box.replaceChildren();
  box.hidden = !p;
  if (!p) return;
  const h = document.createElement("div");
  h.textContent = `Alta pendiente: ${p.item_title} — ${new URL(p.url).hostname}`;
  const iv = select("interval", INTERVAL_OPTIONS);
  iv.value = "360";
  iv.setAttribute("aria-label", "Frecuencia");
  const cur = select("currency", CURRENCIES.map((c) => [c, c || "Moneda: auto"]));
  cur.setAttribute("aria-label", "Moneda de la web");
  const save = document.createElement("button");
  save.type = "button";
  save.className = "primary";
  save.textContent = "Guardar y permitir sitio";
  save.addEventListener("click", () => void savePending(p, Number(iv.value), cur.value));
  const drop = document.createElement("button");
  drop.type = "button";
  drop.textContent = "Descartar";
  drop.addEventListener("click", () => void send({ type: "discardPending" }).then(renderPending));
  box.append(h, iv, cur, save, drop);
}

function describeLast(w: Watch): string {
  if (w.last_status === "error" || (w.last_error && w.last_status !== "ok")) return `Error: ${w.last_error ?? "desconocido"}`;
  if (!w.last_checked_at) return "Sin revisar todavía";
  const price = w.last_price ? `${w.last_price} ${w.last_currency ?? ""}`.trim() : "sin precio";
  const stock = w.last_in_stock === null ? "" : w.last_in_stock ? " · en stock" : " · sin stock";
  return `${price}${stock} · ${new Date(w.last_checked_at).toLocaleString("es-AR")}`;
}

async function renderWatches(): Promise<void> {
  const box = $("watchlist");
  const res = await send<ApiResult<Watch[]>>({ type: "watches" });
  box.replaceChildren();
  if (!res.ok) return;
  for (const w of res.data.filter((x) => x.enabled)) {
    const row = document.createElement("div");
    row.className = "watch";
    const title = document.createElement("b");
    title.textContent = w.item_title;
    const info = document.createElement("div");
    info.textContent = `${w.domain} — ${describeLast(w)}`;
    if (w.last_error) info.className = "err";
    row.append(title, info);
    const origin = `${new URL(w.url).origin}/*`;
    if (!(await chrome.permissions.contains({ origins: [origin] }))) {
      const allow = document.createElement("button");
      allow.type = "button";
      allow.textContent = "Permitir sitio";
      allow.addEventListener("click", async () => {
        if (await chrome.permissions.request({ origins: [origin] })) await renderWatches();
        else say("Sin permiso para ese sitio no se puede revisar.", true);
      });
      row.append(allow);
    }
    const now = document.createElement("button");
    now.type = "button";
    now.textContent = "Revisar ahora";
    now.addEventListener("click", async () => {
      now.disabled = true;
      say(`Revisando ${w.domain}…`);
      const r = await send<{ ok: boolean; error?: string; price?: string }>({ type: "checkOne", id: w.id });
      say(r.ok ? `${w.domain}: ${r.price ?? "ok"}` : `${w.domain}: ${r.error ?? "error"}`, !r.ok);
      await renderWatches();
    });
    row.append(now);
    box.append(row);
  }
}

$("watch").addEventListener("click", () => void openPicker());
$("options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
$("check").addEventListener("click", async () => {
  say("Revisando…");
  const r = await send<{ processed?: number; ok?: number; failed?: number; skipped?: string }>({ type: "checkNow" });
  say(r.skipped ? `No se revisó (${r.skipped}).` : `Revisadas ${r.processed}: ${r.ok} ok, ${r.failed} con error.`);
  await renderWatches();
});
$("pause").addEventListener("click", async () => {
  const paused = $("pause").getAttribute("aria-pressed") !== "true";
  await send({ type: "setPaused", paused });
  await refreshStatus();
});

void refreshStatus();
void renderPending();
void renderWatches();
