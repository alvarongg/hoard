// Opciones: vincular manualmente, probar conexión, pausa global y log de lecturas.
import { describeApiError } from "@/background/client";
import { loadLog } from "@/background/readLog";
import { getSettings, setSettings } from "@/shared/settings";
import type { ApiResult, PingResponse } from "@/types";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function say(text: string, isError = false): void {
  const el = $("result");
  el.textContent = text;
  el.className = isError ? "err" : "";
}

async function renderLog(): Promise<void> {
  const body = $("log");
  body.replaceChildren();
  for (const e of await loadLog()) {
    const tr = document.createElement("tr");
    const cells = [new Date(e.at).toLocaleString("es-AR"), e.domain, e.ok ? "OK" : "Error", e.ok ? e.price : e.error];
    for (const c of cells) {
      const td = document.createElement("td");
      td.textContent = c;
      tr.append(td);
    }
    body.append(tr);
  }
}

async function load(): Promise<void> {
  const s = await getSettings();
  ($("backend") as HTMLInputElement).value = s.backendUrl;
  ($("token") as HTMLInputElement).placeholder = s.token ? "(guardado; pegá otro para reemplazarlo)" : "hoard_…";
  ($("paused") as HTMLInputElement).checked = s.paused;
  await renderLog();
}

async function save(): Promise<void> {
  const token = ($("token") as HTMLInputElement).value;
  await setSettings({ backendUrl: ($("backend") as HTMLInputElement).value, ...(token.trim() ? { token } : {}) });
  ($("token") as HTMLInputElement).value = "";
  say("Guardado.");
  await load();
}

$("save").addEventListener("click", () => void save());
$("test").addEventListener("click", async () => {
  await save();
  const r = (await chrome.runtime.sendMessage({ type: "ping" })) as ApiResult<PingResponse>;
  if (r.ok) say(`Conexión correcta (usuario ${r.data.user}).`);
  else say(describeApiError(r), true);
});
$("paused").addEventListener("change", (e) => void setSettings({ paused: (e.target as HTMLInputElement).checked }));
void load();
