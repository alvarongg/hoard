// Verificación E2E de la recaptura con la extensión REAL (chrome.* reales, service worker real, content script real)
// en Chromium headless=new. Solo el backend y la tienda están simulados (fakeServer.mjs).
// Uso (dentro del contenedor mcr.microsoft.com/playwright, con `npm i playwright@<misma versión>`):
//   EXT_DIR=/work/ext SHOP_HTML=/work/shop.html OUT=/work/out node e2e/recapture.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { PC_WATCH_ID, startFakeServers, TOKEN, WATCH_ID } from "./fakeServer.mjs";

const EXT_ID = "bdbfgefdhpomoooamadlglbchcknmiab";
const APP_PORT = 18085, SHOP_PORT = 18086;
const { EXT_DIR, SHOP_HTML, OUT = "/tmp/out" } = process.env;
mkdirSync(OUT, { recursive: true });
const servers = startFakeServers({ appPort: APP_PORT, shopPort: SHOP_PORT, shopHtmlPath: SHOP_HTML });
const results = [];
const ok = (name, extra = "") => { results.push(name); console.log(`✔ ${name}${extra ? ` — ${extra}` : ""}`); };

const ctx = await chromium.launchPersistentContext(`${OUT}/profile-${Date.now()}`, {
  channel: "chromium", headless: true, locale: "es-AR", viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`],
});
// Ninguna petición sale de la máquina: solo 127.0.0.1.
await ctx.route("**/*", (route) => (new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()));
let sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
assert.equal(new URL(sw.url()).host, EXT_ID);
ok("extensión real cargada (service worker activo)", sw.url());

const app = await ctx.newPage();
await app.goto(`http://127.0.0.1:${APP_PORT}/app`);
const ext = (msg) => app.evaluate(([id, m]) => new Promise((res) => chrome.runtime.sendMessage(id, m, (r) => res(r ?? { noReply: chrome.runtime.lastError?.message ?? null }))), [EXT_ID, msg]);

const ping = await ext({ type: "ping" });
assert.equal(ping.ok, true); assert.equal(ping.version, "0.4.0");
ok("ping desde la app", `versión ${ping.version}`);
assert.equal((await ext({ type: "link", token: TOKEN, backend: `http://127.0.0.1:${APP_PORT}` })).ok, true);
ok("vinculación por mensaje externo");

// Rechazos del mensaje externo
assert.equal((await ext({ type: "recapture", watchId: "../x" })).error, "bad_request");
assert.equal((await ext({ type: "recapture", watchId: "11111111-1111-1111-1111-111111111111" })).error, "not_found");
assert.equal((await ext({ type: "recapture", watchId: PC_WATCH_ID })).error, "pricecharting");
assert.equal((await ext({ type: "recapture", watchId: WATCH_ID, url: "javascript:alert(1)" })).error, "bad_request");
ok("recapture rechaza id inválido, watch ajeno, PriceCharting y url javascript:");

const shopPagePromise = ctx.waitForEvent("page");
const started = await ext({ type: "recapture", watchId: WATCH_ID, field: "stock" });
assert.equal(started.ok, true, JSON.stringify(started));
const shop = await shopPagePromise;
await shop.waitForLoadState("domcontentloaded");
const host = shop.locator("#hoard-recapture-host");
await host.waitFor({ state: "attached", timeout: 15000 });
assert.equal(new URL(shop.url()).searchParams.has("entry_path"), false, "se quitó el parámetro entry_path de la URL abierta");
ok("la app abre la pestaña del watch con el panel de recaptura", shop.url());

const panelText = () => host.locator(".panel").innerText();
let text = await panelText();
for (const s of ["Nombre del producto", "Precio", "Moneda y separadores", "Stock / disponibilidad", "✖ No lee"]) assert.ok(text.includes(s), `falta «${s}»`);
assert.ok(text.includes("$95.000,00"), "el precio actual se lee");
assert.ok(text.includes("95000 ARS"), "interpretación del backend");
ok("el panel lista los campos con estado, valor leído e interpretación", "stock frágil → «No lee»");
await shop.screenshot({ path: `${OUT}/01-panel-inicial.png` });

// Arrastrar el panel (cabecera) hacia la izquierda para no tapar el producto
const hdr = await host.locator(".hdr").boundingBox();
await shop.mouse.move(hdr.x + 40, hdr.y + 10); await shop.mouse.down(); await shop.mouse.move(60, 60, { steps: 8 }); await shop.mouse.up();
const moved = await host.locator(".panel").boundingBox();
assert.ok(moved.x < 100, `panel movido (x=${moved.x})`);
ok("el panel se arrastra con el mouse");

// Modo elegir elemento (arrancó solo por field=stock): marcar el stock visible
assert.ok((await panelText()).includes("Marcá el elemento en la página"));
await shop.locator("#product_form .text-stock").first().scrollIntoViewIfNeeded();
await shop.locator("#product_form .text-stock").first().hover();
const hl = await host.locator(".hl").evaluate((e) => ({ display: getComputedStyle(e).display, tag: e.querySelector(".tag")?.textContent }));
assert.equal(hl.display, "block"); assert.match(hl.tag, /div\.text-stock.*×/);
ok("el hover resalta con etiqueta y tamaño", hl.tag);
const pageClicks = await shop.evaluate(() => { window.__c = 0; document.addEventListener("click", () => window.__c++); return 0; });
await shop.locator("#product_form .text-stock").first().click();
assert.equal(await shop.evaluate(() => window.__c), 0, "el clic de selección no llega a la página");
const cand = host.locator(".cand");
await cand.waitFor();
const candText = await cand.innerText();
assert.ok(candText.includes("¡No te lo pierdas, es el último!"));
const css1 = await cand.locator("code").innerText();
assert.ok(css1.includes("#product_form") && !css1.includes("nth-of-type"), `selector estable: ${css1}`);
assert.equal(await shop.locator(css1).count(), 1);
ok("marcar stock: valor leído y selector estable (sin posiciones), único en la página", css1);
await host.locator('button[aria-label^="Subir"]').click();
const up = await cand.locator("code").innerText();
assert.notEqual(up, css1);
await host.locator('button[aria-label^="Bajar"]').click();
assert.equal(await cand.locator("code").innerText(), css1);
ok("▲ sube al padre y ▼ vuelve", up);
await host.locator('button[data-k="use"]').click();
assert.ok((await panelText()).includes("Cambio sin guardar"));

for (const [field, sel, expectCss] of [["price", "#price_display", "#price_display"], ["name", "h1", "h1.js-product-name.h4.mb-3"]]) {
  await host.locator(`button[data-k="pick:${field}"]`).click();
  await shop.locator(sel).first().click();
  await cand.waitFor();
  const css = await cand.locator("code").innerText();
  assert.ok(css === expectCss || css.endsWith(` ${expectCss}`), `selector de ${field}: ${css}`);
  assert.ok(!css.includes("nth-of-type"));
  assert.equal(await shop.locator(css).count(), 1);
  await host.locator('button[data-k="use"]').click();
  ok(`marcar ${field}`, css);
}
await shop.waitForTimeout(400);
await shop.screenshot({ path: `${OUT}/02-borradores.png` });
assert.ok((await panelText()).includes("95000 ARS"));

// Minimizar y sobrevivir a una recarga de la página (el SW reinyecta el panel; el borrador sigue en storage)
await host.locator('button[data-k="min"]').click();
assert.equal(await host.locator(".body").count(), 0);
await shop.reload(); await shop.waitForLoadState("domcontentloaded");
await host.waitFor({ state: "attached", timeout: 15000 });
assert.equal(await host.locator(".body").count(), 0, "sigue minimizado tras recargar");
await host.locator('button[data-k="min"]').click();
assert.ok((await panelText()).includes("Cambio sin guardar"), "los borradores sobreviven a la recarga");
ok("minimizado y borradores persisten tras recargar la página");

// Guardar y releer
await host.locator('button[data-k="save"]').click();
await host.locator(".result").waitFor({ timeout: 30000 });
const result = await host.locator(".result").innerText();
assert.ok(result.includes("Precio leído: $95.000,00"), result);
assert.equal(servers.state.puts.length, 1);
const put = servers.state.puts[0];
assert.equal(put.selectors.price.css, "#price_display");
assert.ok(put.selectors.stock.css.includes("#product_form") && !put.selectors.stock.css.includes("nth-of-type"));
assert.ok(put.selectors.stock.css2, "se guardó el selector de respaldo");
assert.ok(put.selectors.stock.xpath.startsWith("/html"), "se guardó el xpath");
assert.equal(put.selectors.stock.fragile, undefined);
assert.equal(put.url, `http://127.0.0.1:${SHOP_PORT}/producto/`, "la URL guardada se limpia (sin entry_path)");
ok("Guardar y releer: PUT con selectores estables + respaldos, y relectura real", result.replace(/\n/g, " | "));
await shop.screenshot({ path: `${OUT}/03-guardado.png` });

// Cancelar no cambia nada
const putsBefore = servers.state.puts.length;
await host.locator('button[data-k="cancel"]').click();
assert.equal(await shop.locator("#hoard-recapture-host").count(), 0);
assert.equal(servers.state.puts.length, putsBefore);
ok("Cancelar cierra el panel sin guardar");

// Seguridad: la página de la tienda no puede hablar con la extensión
const shopCanTalk = await shop.evaluate(() => Boolean(globalThis.chrome?.runtime?.sendMessage));
assert.equal(shopCanTalk, false);
ok("una página de otro origen no puede enviar mensajes a la extensión");

await ctx.close(); servers.close();
console.log(JSON.stringify({ passed: results.length, put: servers.state.puts[0]?.selectors?.stock }, null, 1));
