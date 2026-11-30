// Postbuild del build manual de MV3:
//  - escribe dist/manifest.json desde manifest.config.mjs
//  - mueve los HTML emitidos por Vite (src/popup/popup.html → dist/popup.html)
//  - copia _locales / icons si existen
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { manifest } from "../manifest.config.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");

if (!existsSync(dist)) mkdirSync(dist, { recursive: true });

// 1) manifest.json
writeFileSync(join(dist, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

// 2) HTML a la raíz de dist. Vite preserva la ruta src/popup/popup.html.
for (const name of ["popup", "options"]) {
  const nested = join(dist, "src", name, `${name}.html`);
  const flat = join(dist, `${name}.html`);
  if (existsSync(nested)) {
    // Al mover la HTML a la raíz hay que reescribir las rutas relativas
    // (../../x.js → ./x.js).
    const html = readFileSync(nested, "utf8").replace(/(src|href)="(?:\.\.\/)+/g, '$1="./');
    writeFileSync(flat, html);
    rmSync(nested);
  }
}
// limpiar el árbol src/ vacío que deja Vite
rmSync(join(dist, "src"), { recursive: true, force: true });

// 3) _locales
const localesSrc = join(root, "_locales");
if (existsSync(localesSrc)) cpSync(localesSrc, join(dist, "_locales"), { recursive: true });

// 4) iconos si existen
const iconsSrc = join(root, "icons");
if (existsSync(iconsSrc)) cpSync(iconsSrc, join(dist, "icons"), { recursive: true });

const files = readdirSync(dist);
console.log(`[postbuild] dist listo: ${files.join(", ")}`);
