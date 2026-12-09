// Backend y tienda simulados para la verificación E2E de la recaptura (NO es parte de la extensión).
// - APP (puerto A): /app (página de la app), /api/extension/* con el contrato mínimo que usa la extensión.
// - SHOP (puerto S): /producto sirve el HTML de la tienda (sin <script>), el resto aborta.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

export const WATCH_ID = "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b";
export const PC_WATCH_ID = "63816542-1111-4222-8333-444455556666";
export const TOKEN = "hoard_e2e_token";

export function startFakeServers({ appPort, shopPort, shopHtmlPath }) {
  const state = { puts: [], observations: [], watch: null };
  const shopUrl = `http://127.0.0.1:${shopPort}/producto/?entry_path=category`;
  state.watch = {
    id: WATCH_ID, wishlist_item_id: "item-1", url: shopUrl, domain: "127.0.0.1", interval_minutes: 360, enabled: true,
    currency_hint: null, last_checked_at: null, last_status: null, last_error: null, last_name: null, last_price: null,
    last_currency: null, last_in_stock: null, item_title: "Akumajo (fixture)", due: false, label: null, config_version: 1,
    currency_override: "ARS", number_format: "eu",
    selectors: {
      name: { css: "h1.js-product-name.h4.mb-3", xpath: "", sample: "x", attr: null },
      price: { css: "#price_display", xpath: "", sample: "$95.000,00", attr: null },
      stock: { css: "body > div:nth-of-type(15) > div > form > div:nth-of-type(2)", xpath: "", sample: "", attr: null },
    },
  };
  const pcWatch = { ...state.watch, id: PC_WATCH_ID, selectors: { adapter: "pricecharting" }, url: "https://www.pricecharting.com/game/x/y" };
  const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const body = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b ? JSON.parse(b) : {})); });

  const app = createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${appPort}`);
    if (url.pathname === "/app") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>HOARD app</title><h1>HOARD (simulada)</h1>"); }
    if (!url.pathname.startsWith("/api/extension/")) return json(res, 404, {});
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { detail: "token" });
    const p = url.pathname.slice("/api/extension".length);
    if (p === "/ping") return json(res, 200, { ok: true, user: "e2e", fx: { rate_type: "x", side: "x", display: "x" } });
    if (p === "/watches" && req.method === "GET") return json(res, 200, [state.watch, pcWatch]);
    if (p.startsWith("/watches/") && p.endsWith("/observations")) { state.observations.push(await body(req)); return json(res, 200, {}); }
    if (p === `/watches/${WATCH_ID}` && req.method === "PUT") {
      const patch = await body(req);
      state.puts.push(patch);
      state.watch = { ...state.watch, ...patch, selectors: patch.selectors ?? state.watch.selectors };
      return json(res, 200, state.watch);
    }
    if (p === "/preview") {
      const b = await body(req);
      const txt = String(b.price_text ?? "");
      const m = txt.match(/([\d.]+),(\d{2})/);
      const price = m ? Number(m[1].replace(/\./g, "") + "." + m[2]) : null;
      return json(res, 200, { price, currency: b.currency_override ?? "ARS", currency_source: "override", detected_currency: null,
        stock: { status: b.stock_text ? "last_one" : "unknown", quantity: null, source: "text", reason: b.stock_text ?? null } });
    }
    return json(res, 404, {});
  });

  const html = readFileSync(shopHtmlPath, "utf8").replace(/<script[\s\S]*?<\/script>/gi, "");
  const shop = createServer((req, res) => {
    if (req.url.startsWith("/producto")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(html); }
    res.writeHead(404); res.end();
  });
  app.listen(appPort, "127.0.0.1");
  shop.listen(shopPort, "127.0.0.1");
  return { state, shopUrl, close: () => { app.close(); shop.close(); } };
}
