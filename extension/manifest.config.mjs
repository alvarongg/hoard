// Fuente única del manifest MV3. `scripts/postbuild.mjs` lo escribe como
// dist/manifest.json. Variables de build: APP_ORIGIN, BACKEND_URL.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

export const DEFAULT_BACKEND = "http://192.168.0.9:8085";
export const DEFAULT_APP_ORIGIN = "http://192.168.0.9:8085";
const DEV_APP_ORIGIN = "http://localhost:5173";

export const BACKEND_URL = (process.env.BACKEND_URL || DEFAULT_BACKEND).replace(/\/+$/, "");
export const APP_ORIGIN = (process.env.APP_ORIGIN || DEFAULT_APP_ORIGIN).replace(/\/+$/, "");
export const ALLOWED_APP_ORIGINS = Array.from(new Set([APP_ORIGIN, DEV_APP_ORIGIN]));

function readKey() {
  const p = join(root, "manifest.key.b64");
  return existsSync(p) ? readFileSync(p, "utf8").replace(/\s+/g, "") : undefined;
}
const key = readKey();

export const manifest = {
  manifest_version: 3,
  ...(key ? { key } : {}),
  name: "HOARD Price Watch",
  version: JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version,
  description:
    "Vigila precio y stock de los ítems de tu wishlist de HOARD usando tu navegador. Modo solo lectura: nunca envía formularios ni hace clic en las webs.",
  minimum_chrome_version: "116",
  action: { default_popup: "popup.html", default_title: "HOARD Price Watch" },
  options_ui: { page: "options.html", open_in_tab: true },
  background: { service_worker: "background.js", type: "module" },
  externally_connectable: { matches: ALLOWED_APP_ORIGINS.map((o) => `${o}/*`) },
  permissions: ["storage", "alarms", "scripting", "tabs", "activeTab", "contextMenus"],
  host_permissions: [`${BACKEND_URL}/*`],
  optional_host_permissions: ["https://*/*", "http://*/*"],
};

export default manifest;
