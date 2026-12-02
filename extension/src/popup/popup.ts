// Popup: estado, alta de watches y confirmación del alta pendiente.
import { describeApiError } from "@/background/client";
import { t } from "@/shared/i18n";
import { describeWatch, originOf } from "@/shared/watchStatus";
import { buildEditPanel } from "./editPanel";
import type { Diagnosis } from "@/background/sw";
import type { ApiResult, PendingWatch, PingResponse, ReadLogEntry, Watch, WishlistOption } from "@/types";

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

/** Abre el panel de captura de imágenes en la pestaña activa (pide el permiso de sitios una vez). */
async function startCapture(): Promise<void> {
  const tab = await activeTab();
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) return say("Abrí una página http(s) para capturar imágenes.", true);
  const origins = ["https://*/*", "http://*/*"];
  if (!(await chrome.permissions.contains({ origins }))) await chrome.permissions.request({ origins }).catch(() => false);
  const r = await send<{ ok: boolean; error?: string }>({ type: "beginCapture", tabId: tab.id });
  if (!r.ok) return say(r.error ?? "No se pudo abrir el panel.", true);
  window.close();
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

function fmtAgo(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "hace instantes";
  return mins < 60 ? `hace ${mins} min` : `hace ${Math.round(mins / 60)} h`;
}

async function renderDiagnosis(): Promise<Diagnosis> {
  const d = await send<Diagnosis>({ type: "diagnose" });
  const box = $("diag");
  const parts: string[] = [];
  if (!d.linked) parts.push("No vinculada: no puede escanear.");
  else if (d.apiError) parts.push(`No se puede leer la lista de watches: ${d.apiErrorText ?? "error"}`);
  else {
    const last = d.last;
    parts.push(
      last
        ? `Último ciclo ${fmtAgo(last.at)}: ${last.skipped ? `no se revisó (${last.skipped}${last.error ? ` · ${last.error}` : ""})` : `${last.processed} revisadas, ${last.ok} ok, ${last.failed} con error${last.blocked ? `, ${last.blocked} en espera` : ""}`}`
        : "Todavía no corrió ningún ciclo.",
    );
    parts.push(d.paused ? "En pausa: no escanea." : d.nextRunAt ? `Próximo ciclo: ${new Date(d.nextRunAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}` : "Alarma no programada (se reprograma al reabrir).");
    if (d.running) parts.push("Escaneando ahora…");
  }
  box.textContent = parts.join(" · ");
  renderPermissionBar(d.missingOrigins);
  return d;
}

function renderPermissionBar(missing: string[]): void {
  const box = $("perm");
  box.replaceChildren();
  box.hidden = missing.length === 0;
  if (!missing.length) return;
  const text = document.createElement("div");
  text.textContent = `Sin permiso para ${missing.length} sitio(s): ${missing.map((o) => new URL(o.replace("/*", "/")).hostname).join(", ")}. No se pueden escanear hasta permitirlos.`;
  const allow = document.createElement("button");
  allow.type = "button";
  allow.className = "primary";
  allow.textContent = "Permitir todos";
  allow.addEventListener("click", async () => {
    if (!(await chrome.permissions.request({ origins: missing }))) return say("Sin permiso no se puede escanear.", true);
    await rescanOrigins(missing);
    await renderAll();
  });
  box.append(text, allow);
}

/** Tras conceder un sitio, reescanear sus watches ya (no esperar al próximo vencimiento). */
async function rescanOrigins(origins: string[]): Promise<void> {
  const res = await send<ApiResult<Watch[]>>({ type: "watches" });
  if (!res.ok) return;
  for (const w of res.data.filter((x) => x.enabled && origins.includes(originOf(x.url)))) {
    say(`Revisando ${w.domain}…`);
    await send({ type: "checkOne", id: w.id });
  }
  say("Listo.");
}

async function renderActivity(): Promise<void> {
  const ol = $("activityLog");
  ol.replaceChildren();
  const log = await send<ReadLogEntry[]>({ type: "log" });
  for (const e of log.slice(0, 8)) {
    const li = document.createElement("li");
    li.textContent = `${fmtAgo(e.at)} · ${e.domain} · ${e.ok ? `OK ${e.price}` : `Error: ${e.error}`}`;
    if (!e.ok) li.className = "err";
    ol.append(li);
  }
  if (!log.length) ol.textContent = "Sin actividad todavía.";
}

async function renderWatches(): Promise<void> {
  const box = $("watchlist");
  const res = await send<ApiResult<Watch[]>>({ type: "watches" });
  box.replaceChildren();
  if (!res.ok) return;
  for (const w of res.data.filter((x) => x.enabled)) {
    const origin = originOf(w.url);
    const hasPermission = await chrome.permissions.contains({ origins: [origin] });
    const view = describeWatch(w, Date.now(), hasPermission);
    const row = document.createElement("div");
    row.className = "watch";
    const title = document.createElement("b");
    title.textContent = w.item_title;
    const badge = document.createElement("span");
    badge.className = `badge ${view.state}`;
    badge.textContent = view.label;
    title.append(badge);
    const info = document.createElement("div");
    const price = w.last_price ? `${w.last_price} ${w.last_currency ?? ""}`.trim() : "sin precio";
    const stock = w.last_stock_status && w.last_stock_status !== "unknown"
      ? ` · stock: ${w.last_stock_status}${w.last_stock_quantity != null ? ` (${w.last_stock_quantity})` : ""}`
      : "";
    info.textContent = `${w.label || w.domain} — ${price}${stock} · ${view.lastText} · ${view.nextText}`;
    row.append(title, info);
    if (view.reason) {
      const why = document.createElement("div");
      why.className = "err";
      why.textContent = view.reason;
      row.append(why);
    }
    if (!hasPermission) {
      const allow = document.createElement("button");
      allow.type = "button";
      allow.textContent = "Permitir sitio";
      allow.addEventListener("click", async () => {
        if (await chrome.permissions.request({ origins: [origin] })) {
          await rescanOrigins([origin]);
          await renderAll();
        } else say("Sin permiso para ese sitio no se puede revisar.", true);
      });
      row.append(allow);
    }
    const now = document.createElement("button");
    now.type = "button";
    now.textContent = "Escanear ahora";
    now.addEventListener("click", async () => {
      now.disabled = true;
      say(`Revisando ${w.domain}…`);
      const r = await send<{ ok: boolean; error?: string; price?: string }>({ type: "checkOne", id: w.id });
      say(r.ok ? `${w.domain}: ${r.price ?? "ok"}` : `${w.domain}: ${r.error ?? "error"}`, !r.ok);
      await renderAll();
    });
    row.append(now);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Editar";
    edit.setAttribute("aria-expanded", "false");
    let panel: HTMLElement | null = null;
    edit.addEventListener("click", () => {
      if (panel) {
        panel.remove();
        panel = null;
        edit.setAttribute("aria-expanded", "false");
        return;
      }
      panel = buildEditPanel(w, { send, say, refresh: renderAll, ensurePermission });
      row.append(panel);
      edit.setAttribute("aria-expanded", "true");
    });
    row.append(edit);
    box.append(row);
  }
  if (!box.children.length) box.textContent = "No hay páginas vigiladas todavía.";
}

/** Pide el permiso de un sitio dentro del gesto del usuario (si ya lo tiene, no pregunta). */
async function ensurePermission(originGlob: string): Promise<boolean> {
  if (await chrome.permissions.contains({ origins: [originGlob] })) return true;
  return chrome.permissions.request({ origins: [originGlob] }).catch(() => false);
}

/** Recaptura pedida desde la app web que quedó esperando el permiso del sitio. */
async function renderRecapture(): Promise<void> {
  const box = $("recap");
  box.replaceChildren();
  const p = await send<{ watchId: string; label: string; origin: string } | null>({ type: "recapturePending" });
  box.hidden = !p;
  if (!p) return;
  const go = document.createElement("button");
  go.type = "button";
  go.className = "primary";
  go.textContent = t("allowAndStart");
  go.addEventListener("click", async () => {
    if (!(await ensurePermission(`${p.origin}/*`))) return say(t("err.needs_permission", { origin: p.origin }), true);
    const r = await send<{ ok: boolean; error?: string }>({ type: "recaptureResume" });
    if (!r.ok) return say(r.error ?? "error", true);
    window.close();
  });
  box.append(Object.assign(document.createElement("div"), { textContent: t("pendingTitle", { label: p.label }) }), go);
}

async function renderAll(): Promise<void> {
  await Promise.all([renderDiagnosis(), renderWatches(), renderActivity(), refreshStatus(), renderRecapture()]);
}

$("watch").addEventListener("click", () => void openPicker());
$("capture").addEventListener("click", () => void startCapture());
$("options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
$("check").addEventListener("click", async () => {
  say("Revisando…");
  const r = await send<{ processed?: number; ok?: number; failed?: number; skipped?: string }>({ type: "checkNow" });
  say(r.skipped ? `No se revisó (${r.skipped}).` : `Revisadas ${r.processed}: ${r.ok} ok, ${r.failed} con error.`);
  await renderAll();
});
$("pause").addEventListener("click", async () => {
  const paused = $("pause").getAttribute("aria-pressed") !== "true";
  await send({ type: "setPaused", paused });
  await refreshStatus();
});

void renderPending();
void renderAll();
