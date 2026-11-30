// Empaqueta dist/ en hoard-pricewatch-extension.zip usando el `zip` del sistema.
// (Sin dependencia de npm; si `zip` no está, lo avisa pero no falla: el
// entregable sigue siendo dist/.)
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const out = join(root, "hoard-pricewatch-extension.zip");

if (!existsSync(dist)) {
  console.error("[zip] falta dist/. Corré `npm run build` primero.");
  process.exit(1);
}

try {
  execFileSync("zip", ["-r", "-FS", out, "."], { cwd: dist, stdio: "inherit" });
  console.log(`[zip] creado: ${out}`);
} catch (e) {
  console.warn(
    `[zip] no se encontró el binario 'zip'. El build está en ${dist}; ` +
      `instalá 'zip' (p. ej. apt-get install zip) para empaquetarlo, o comprimí dist/ a mano. Detalle: ${String(e)}`,
  );
  process.exit(0);
}
