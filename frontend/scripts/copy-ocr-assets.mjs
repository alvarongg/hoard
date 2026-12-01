// Copies the tesseract.js worker and wasm core from node_modules into
// public/ocr so OCR runs fully offline. Language data
// (<lang>.traineddata.gz) is NOT bundled: place it in public/ocr/lang/
// (or mount it at /ocr/lang in nginx). See docs/USER_GUIDE.md.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const worker = join(root, "node_modules/tesseract.js/dist/worker.min.js");
const coreDir = join(root, "node_modules/tesseract.js-core");
const target = join(root, "public/ocr");

if (!existsSync(worker) || !existsSync(coreDir)) {
  console.warn("[ocr] tesseract.js not installed; skipping asset copy");
  process.exit(0);
}

mkdirSync(join(target, "core"), { recursive: true });
mkdirSync(join(target, "lang"), { recursive: true });
cpSync(worker, join(target, "worker.min.js"));
for (const file of readdirSync(coreDir)) {
  if (file.startsWith("tesseract-core")) {
    cpSync(join(coreDir, file), join(target, "core", file));
  }
}
console.log("[ocr] copied worker and core to public/ocr");
