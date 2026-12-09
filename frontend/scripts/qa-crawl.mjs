#!/usr/bin/env node
/**
 * H.O.A.R.D. QA crawler: signs in as the read-only viewer, visits every router path
 * (ids discovered through the API) in light/dark x 3 viewports and reports problems.
 *
 * Env (all optional unless noted):
 *   BASE_URL            default http://127.0.0.1:8085
 *   QA_USER             default qa-viewer
 *   QA_PASS | QA_CRED_FILE   password, or a file whose first line is the password
 *   QA_SESSION_COOKIE   ready-made signed `hoard_session` value (skips the login call)
 *   THEME               light | dark | both (default both)
 *   VIEWPORT            all | desktop | laptop | mobile | comma list (default all)
 *   ROUTES              substring filter(s), comma separated, on the route path
 *   OUT_DIR             default /mnt/user/appdata/hoard-qa/<YYYY-MM-DD>
 *   SETTLE_MS           wait after network idle (default 700)
 *   SHOTS               0 to skip screenshots (default 1)
 *   EXTRA_SHOTS         1 to also capture item-sheet tabs and an opened select
 *
 * Run (Unraid, version must match `npm ci`, see package-lock @playwright/test):
 *   docker run --rm --network host -v $PWD:/w -w /w -e BASE_URL=... -e QA_CRED_FILE=... \
 *     -v /mnt/user/appdata/hoard-qa:/mnt/user/appdata/hoard-qa \
 *     mcr.microsoft.com/playwright:v<ver>-noble node frontend/scripts/qa-crawl.mjs
 * Only GET requests are issued by the crawler itself.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = require(path.join(here, "..", "node_modules", "playwright"));
const AXE_SOURCE = fs.readFileSync(
  require.resolve(path.join(here, "..", "node_modules", "axe-core", "axe.min.js")),
  "utf8",
);

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:8085").replace(/\/$/, "");
const USER = process.env.QA_USER ?? "qa-viewer";
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 700);
const SHOTS = process.env.SHOTS !== "0";
const TODAY = new Date().toISOString().slice(0, 10);
const OUT_DIR = process.env.OUT_DIR ?? `/mnt/user/appdata/hoard-qa/${TODAY}`;
const SESSION_COOKIE = "hoard_session";

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080, mobile: false },
  laptop: { width: 1280, height: 800, mobile: false },
  mobile: { width: 390, height: 844, mobile: true },
};
const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];
// Responses that are expected for a read-only, non-admin account.
const EXPECTED_STATUS = [{ status: 403, pattern: /\/api\/(users|backups)/ }];
const MIN_TARGET_PX = 44;
const MAX_ITEMS_PER_CHECK = 12;

function password() {
  if (process.env.QA_PASS) return process.env.QA_PASS;
  const file = process.env.QA_CRED_FILE;
  if (file) return fs.readFileSync(file, "utf8").split("\n")[0].trim();
  return "";
}

function pick(list, key = "id") {
  const rows = Array.isArray(list) ? list : (list?.items ?? list?.results ?? []);
  return rows.map((r) => r?.[key]).filter(Boolean);
}

async function getJson(api, url) {
  const res = await api.get(`${BASE_URL}${url}`);
  if (!res.ok()) return null;
  return res.json().catch(() => null);
}

/** Static router paths plus ids found through the API. */
async function discoverRoutes(api) {
  const routes = [
    "/", "/collections", "/catalogs", "/catalogs/manage", "/suppliers", "/wishlist", "/search",
    "/my-items", "/stats", "/pending", "/loans", "/maintenance", "/accessories", "/export",
    "/import", "/trash", "/price-import", "/settings", "/settings/catalog-import",
    "/settings/backups", "/settings/account", "/settings/general", "/settings/users",
    "/locations", "/labels", "/audits", "/scan", "/dashboard/alerts", "/dashboard/movers",
  ];
  const collections = pick(await getJson(api, "/api/collections?limit=500"));
  for (const id of collections.slice(0, 3)) {
    routes.push(`/collections/${id}`, `/collections/${id}/gaps`, `/collections/${id}/shelf`);
    const items = pick(await getJson(api, `/api/collections/${id}/items?limit=3`));
    for (const itemId of items.slice(0, 2)) routes.push(`/collections/${id}/items/${itemId}`);
    if (items[0]) routes.push(`/i/${items[0]}`);
  }
  const catalogs = pick(await getJson(api, "/api/catalogs?limit=500"));
  for (const id of catalogs.slice(0, 3)) {
    routes.push(`/catalogs/${id}`);
    const items = pick(await getJson(api, `/api/catalogs/${id}/items?limit=2`));
    if (items[0]) routes.push(`/catalogs/${id}/items/${items[0]}`);
  }
  for (const id of pick(await getJson(api, "/api/wishlist?limit=500")).slice(0, 3)) {
    routes.push(`/wishlist/${id}`);
  }
  const locations = pick(await getJson(api, "/api/locations"));
  for (const id of locations.slice(0, 2)) routes.push(`/locations/${id}`, `/l/${id}`);
  for (const id of pick(await getJson(api, "/api/audits")).slice(0, 1)) routes.push(`/audits/${id}`);
  const filter = (process.env.ROUTES ?? "").split(",").filter(Boolean);
  const unique = [...new Set(routes)];
  return filter.length ? unique.filter((r) => filter.some((f) => r.includes(f))) : unique;
}

/** Runs in the page: layout/visual checks that axe does not cover. */
function pageChecks({ minTarget, maxItems, mobile }) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const describe = (el) => {
    const text = (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${text}"`;
  };
  const out = { overflow: null, targets: [], selects: [], images: [], clipped: [] };
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) {
    out.overflow = { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
  }
  if (mobile) {
    const sel = "a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab]";
    for (const el of document.querySelectorAll(sel)) {
      if (!visible(el) || el.closest("[aria-hidden=true]")) continue;
      if (el.matches(".sr-only,[class*=sr-only]")) continue;
      // A checkbox/radio is hit through its label: measure the label when there is one.
      const isToggle = el.matches("input[type=checkbox],input[type=radio]");
      const hit = isToggle ? (el.closest("label") ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null)) : null;
      const r = (hit ?? el).getBoundingClientRect();
      if (r.width < minTarget || r.height < minTarget) {
        out.targets.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
  }
  const canvas = document.createElement("canvas").getContext("2d");
  for (const el of document.querySelectorAll("select")) {
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const label = el.selectedOptions[0]?.textContent?.trim() ?? "";
    canvas.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const textWidth = canvas.measureText(label).width;
    const padL = parseFloat(s.paddingLeft);
    const padR = parseFloat(s.paddingRight);
    const customArrow = s.appearance === "none" || s.webkitAppearance === "none";
    const hasArrowBg = s.backgroundImage && s.backgroundImage !== "none";
    const need = textWidth + padL + padR;
    const reasons = [];
    if (customArrow && hasArrowBg && padR < 24) reasons.push(`padding-right ${padR}px < 24px under custom arrow`);
    if (need > el.clientWidth + 1) reasons.push(`text ${Math.round(need)}px > box ${el.clientWidth}px`);
    if (reasons.length) out.selects.push(`${describe(el)}: ${reasons.join("; ")}`);
  }
  for (const el of document.querySelectorAll("[aria-haspopup=listbox],[role=combobox]")) {
    if (!visible(el)) continue;
    const icon = el.querySelector("svg");
    const textEl = [...el.querySelectorAll("span,div")].find((n) => n.children.length === 0 && n.textContent.trim());
    if (!icon || !textEl) continue;
    const range = document.createRange();
    range.selectNodeContents(textEl);
    const t = range.getBoundingClientRect();
    const i = icon.getBoundingClientRect();
    const overlap = Math.min(t.right, i.right) - Math.max(t.left, i.left);
    if (overlap > 1 && Math.min(t.bottom, i.bottom) - Math.max(t.top, i.top) > 1) {
      out.selects.push(`${describe(el)}: text overlaps icon by ${Math.round(overlap)}px`);
    }
  }
  for (const img of document.images) {
    if (!visible(img) || !img.getAttribute("src")) continue;
    if (img.complete && img.naturalWidth === 0) out.images.push(img.getAttribute("src").slice(0, 120));
  }
  for (const el of document.querySelectorAll("h1,h2,h3,h4,p,span,a,button,label,td,th,li,div")) {
    if (el.children.length > 0 || !el.textContent.trim() || !visible(el)) continue;
    const s = getComputedStyle(el);
    if (el.scrollWidth <= el.clientWidth + 1 || el.clientWidth <= 2) continue; // <=2px: sr-only / skip links
    if (s.overflow === "visible" && s.overflowX === "visible") continue;
    if (s.textOverflow === "ellipsis") continue;
    out.clipped.push(`${describe(el)} content ${el.scrollWidth}px in ${el.clientWidth}px`);
  }
  const cap = (list) => ({ count: list.length, items: list.slice(0, maxItems) });
  return {
    overflow: out.overflow,
    targets: cap(out.targets),
    selects: cap(out.selects),
    images: cap(out.images),
    clipped: cap(out.clipped),
  };
}

function isExpected(status, url) {
  return EXPECTED_STATUS.some((e) => e.status === status && e.pattern.test(url));
}

/** Waits until skeletons/spinners/aria-busy are gone and the main region has content. */
async function waitForContent(page) {
  await page
    .waitForFunction(
      () => {
        const main = document.querySelector("main") ?? document.body;
        if (!main || main.innerText.trim().length < 20) return false;
        const busy = document.querySelector("[aria-busy=true],.hoard-skeleton,[role=progressbar][aria-label*=oading],.animate-spin");
        return !busy;
      },
      undefined,
      { timeout: 15000 },
    )
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
}

/** Extra captures: item sheet tabs and an opened select, to look at them by eye. */
async function extraShots(page, route, theme, vpName, shotDir) {
  const shot = (name) => page.screenshot({ path: path.join(shotDir, `${slug(route)}__${name}__${theme}__${vpName}.png`), fullPage: false }).catch(() => {});
  if (/\/items\/[^/]+$|^\/i\/[^/]+$/.test(route)) {
    for (const tab of ["mantenimiento", "prestamo", "precios", "historial"]) {
      await page.goto(`${BASE_URL}${route}?tab=${tab}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
      await waitForContent(page);
      await page.waitForTimeout(SETTLE_MS);
      await page.screenshot({ path: path.join(shotDir, `${slug(route)}__tab-${tab}__${theme}__${vpName}.png`), fullPage: true }).catch(() => {});
    }
  }
  const select = page.locator("select:visible").first();
  if (await select.count()) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
    await waitForContent(page);
    await select.scrollIntoViewIfNeeded().catch(() => {});
    await select.focus().catch(() => {});
    await page.keyboard.press("Alt+ArrowDown").catch(() => {});
    await page.waitForTimeout(400);
    await shot("select-open");
    await page.keyboard.press("Escape").catch(() => {});
  }
}

async function auditPage(page, route, theme, vpName, vp, shotDir) {
  const findings = [];
  const add = (severity, check, message, extra = {}) =>
    findings.push({ severity, check, route, theme, viewport: vpName, message, ...extra });
  const consoleErrors = [];
  const bad = [];
  const onConsole = (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 300));
  const onPageError = (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 300)}`);
  const onResponse = (r) => {
    const s = r.status();
    if (s >= 400 && !isExpected(s, r.url())) bad.push({ status: s, url: r.url().replace(BASE_URL, "") });
  };
  const onFailed = (r) =>
    bad.push({ status: 0, url: r.url().replace(BASE_URL, ""), failure: r.failure()?.errorText });
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  try {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle", timeout: 45000 });
  } catch (e) {
    add("high", "navigation", `navigation did not settle: ${String(e.message).split("\n")[0]}`);
  }
  await waitForContent(page);
  await page.waitForTimeout(SETTLE_MS);
  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  page.off("response", onResponse);
  page.off("requestfailed", onFailed);

  for (const msg of [...new Set(consoleErrors)]) add("high", "console", msg);
  for (const b of bad) {
    const sev = b.status >= 500 || b.status === 0 ? "high" : "medium";
    add(sev, "network", `${b.status || "FAILED"} ${b.url}${b.failure ? ` (${b.failure})` : ""}`);
  }
  if (vp.mobile && !(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) {
    add("info", "crawler", "touch emulation lost: (pointer: coarse) does not match");
  }
  const checks = await page.evaluate(pageChecks, {
    minTarget: MIN_TARGET_PX,
    maxItems: MAX_ITEMS_PER_CHECK,
    mobile: vp.mobile,
  });
  if (checks.overflow) {
    add(vp.mobile ? "high" : "medium", "overflow-x",
      `horizontal overflow ${checks.overflow.scrollWidth}px > ${checks.overflow.clientWidth}px`);
  }
  if (checks.targets.count) {
    add("low", "tap-target", `${checks.targets.count} targets < ${MIN_TARGET_PX}px`, { items: checks.targets.items });
  }
  if (checks.selects.count) {
    add("high", "select-overlap", `${checks.selects.count} select(s) with text under the arrow`, { items: checks.selects.items });
  }
  if (checks.images.count) add("high", "broken-image", `${checks.images.count} broken image(s)`, { items: checks.images.items });
  if (checks.clipped.count) add("medium", "clipped-text", `${checks.clipped.count} clipped text element(s)`, { items: checks.clipped.items });

  await page.evaluate(AXE_SOURCE);
  const axe = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
  const axeSeverity = { critical: "critical", serious: "high", moderate: "medium", minor: "low" };
  for (const v of axe.violations) {
    add(axeSeverity[v.impact] ?? "info", `axe:${v.id}`, `${v.help} (${v.nodes.length} node(s))`, {
      items: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} :: ${(n.failureSummary ?? "").split("\n")[1] ?? ""}`.trim()),
    });
  }
  if (SHOTS) {
    const file = path.join(shotDir, `${slug(route)}__${theme}__${vpName}.png`);
    await page.screenshot({ path: file, fullPage: true }).catch(() => {});
    if (process.env.EXTRA_SHOTS === "1") await extraShots(page, route, theme, vpName, shotDir);
  }
  return findings;
}

const slug = (route) => (route === "/" ? "home" : route.replace(/^\//, "").replace(/[^\w-]+/g, "_"));

function selectList(raw, all) {
  const wanted = (raw ?? "all").split(",").map((s) => s.trim()).filter(Boolean);
  return wanted.includes("all") ? all : wanted.filter((w) => all.includes(w));
}

function renderMarkdown(meta, findings) {
  const rank = (s) => SEVERITY_ORDER.indexOf(s);
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.severity}|${f.check}|${f.message.replace(/\d+/g, "N")}`;
    const g = groups.get(key) ?? { ...f, where: new Set(), count: 0 };
    g.where.add(`${f.route} [${f.theme}/${f.viewport}]`);
    g.count += 1;
    groups.set(key, g);
  }
  const sorted = [...groups.values()].sort((a, b) => rank(a.severity) - rank(b.severity) || b.where.size - a.where.size);
  const bySev = Object.fromEntries(SEVERITY_ORDER.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  const lines = [
    `# QA crawl ${meta.startedAt}`, "",
    `Base: ${meta.baseUrl} | user: ${meta.user} | themes: ${meta.themes.join(",")} | viewports: ${meta.viewports.join(",")}`,
    `Pages audited: ${meta.pages} (${meta.routes} routes). Findings: ${findings.length} -> ` +
      SEVERITY_ORDER.map((s) => `${s}: ${bySev[s]}`).join(", "), "",
  ];
  for (const g of sorted) {
    const places = [...g.where];
    lines.push(`## [${g.severity}] ${g.check}: ${g.message}`, `Seen on ${places.length} page/theme/viewport combination(s):`);
    lines.push(...places.slice(0, 8).map((p) => `- ${p}`));
    if (places.length > 8) lines.push(`- ... +${places.length - 8} more`);
    if (g.items?.length) lines.push("", "Examples:", ...g.items.slice(0, 5).map((i) => `- \`${i}\``));
    lines.push("");
  }
  return lines.join("\n");
}

async function main() {
  const themes = process.env.THEME && process.env.THEME !== "both" ? [process.env.THEME] : ["light", "dark"];
  const vpNames = selectList(process.env.VIEWPORT, Object.keys(VIEWPORTS));
  const shotDir = path.join(OUT_DIR, "screenshots");
  fs.mkdirSync(shotDir, { recursive: true });

  let browser = await chromium.launch();
  const bootstrap = await browser.newContext();
  if (process.env.QA_SESSION_COOKIE) {
    await bootstrap.addCookies([{ name: SESSION_COOKIE, value: process.env.QA_SESSION_COOKIE, url: BASE_URL }]);
  } else {
    const res = await bootstrap.request.post(`${BASE_URL}/api/auth/login`, { data: { username: USER, password: password() } });
    if (!res.ok()) throw new Error(`login failed: HTTP ${res.status()}`);
  }
  const me = await getJson(bootstrap.request, "/api/auth/me");
  if (me?.role !== "viewer") {
    console.warn(`WARNING: signed in as role=${me?.role}; the crawler only issues GETs, but a viewer is recommended`);
  }
  const routes = await discoverRoutes(bootstrap.request);
  const storage = await bootstrap.storageState();
  await bootstrap.close();

  const findings = [];
  let pages = 0;
  for (const vpName of vpNames) {
    const vp = VIEWPORTS[vpName];
    // Fresh browser per viewport: Chromium keeps the first context's pointer/hover media
    // features, so a touch viewport after a desktop one would not match (pointer: coarse).
    await browser.close();
    browser = await chromium.launch();
    for (const theme of themes) {
      const context = await browser.newContext({
        storageState: storage,
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.mobile,
        isMobile: vp.mobile,
        colorScheme: theme,
        serviceWorkers: "block",
      });
      await context.addInitScript((t) => localStorage.setItem("hoard.theme", t), theme);
      for (const route of routes) {
        pages += 1;
        // New page per route: a full-page screenshot resets the device-metrics override and
        // drops touch emulation, so a reused page stops matching (pointer: coarse).
        const page = await context.newPage();
        try {
          findings.push(...(await auditPage(page, route, theme, vpName, vp, shotDir)));
        } catch (e) {
          findings.push({ severity: "high", check: "crawler", route, theme, viewport: vpName, message: String(e.message).split("\n")[0] });
        }
        await page.close().catch(() => {});
      }
      await context.close();
      console.log(`done ${vpName}/${theme}: ${findings.length} findings so far`);
    }
  }
  await browser.close();

  const meta = { startedAt: new Date().toISOString(), baseUrl: BASE_URL, user: USER, themes, viewports: vpNames, routes: routes.length, pages };
  const rank = (s) => SEVERITY_ORDER.indexOf(s);
  findings.sort((a, b) => rank(a.severity) - rank(b.severity));
  fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify({ meta, findings }, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "report.md"), renderMarkdown(meta, findings));
  const bySev = SEVERITY_ORDER.map((s) => `${s}=${findings.filter((f) => f.severity === s).length}`).join(" ");
  console.log(`Report: ${OUT_DIR}/report.md (${pages} pages, ${findings.length} findings: ${bySev})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
