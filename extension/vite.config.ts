import { resolve } from "node:path";
import { defineConfig } from "vite";

// Build manual de MV3 (sin crxjs): cada entry se emite con nombre estable
// bajo dist/ y el postbuild copia manifest + estáticos. El SW/popup/options se
// emiten como ESM; el content y el mainworld van en sus propios configs IIFE
// (Chrome no permite ESM en content scripts).
export default defineConfig({
  base: "./",
  define: {
    __APP_ORIGIN__: JSON.stringify(process.env.APP_ORIGIN ?? ""),
    __BACKEND_URL__: JSON.stringify(process.env.BACKEND_URL ?? ""),
  },
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    modulePreload: false,
    rollupOptions: {
      input: {
        background: resolve(__dirname, "src/background/sw.ts"),
        popup: resolve(__dirname, "src/popup/popup.html"),
        options: resolve(__dirname, "src/options/options.html"),
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name].js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["test/**/*.test.ts"],
  },
});
