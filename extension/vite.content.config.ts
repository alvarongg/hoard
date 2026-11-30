import { resolve } from "node:path";
import { defineConfig } from "vite";

// Build dedicado del content script como IIFE (un único archivo sin imports),
// porque Chrome no admite ESM en content scripts. Se ejecuta tras el build
// principal y escribe dist/content.js sin vaciar el resto de dist/.
export default defineConfig({
  define: {
    __APP_ORIGIN__: JSON.stringify(process.env.APP_ORIGIN ?? ""),
    __BACKEND_URL__: JSON.stringify(process.env.BACKEND_URL ?? ""),
  },
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: resolve(__dirname, "src/content/main.ts"),
      formats: ["iife"],
      name: "HoardPriceWatchContent",
      fileName: () => "content.js",
    },
  },
});
