// The static Character Factory demo (factory.html). Data comes from scripts/build_factory_demo.py.
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** The home-screen app files (public/): the demo's own public folder is generated data, so these are added here. */
const APP_FILES = ["manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
const appFiles = (): Plugin => ({
  name: "app-files",
  generateBundle() {
    for (const f of APP_FILES) this.emitFile({ type: "asset", fileName: f, source: readFileSync(new URL(`public/${f}`, import.meta.url)) });
  },
});

export default defineConfig({
  plugins: [react(), appFiles()],
  base: "./",
  publicDir: "../../var/factory-demo/public",
  build: { outDir: "../../var/factory-demo/dist", emptyOutDir: true, rollupOptions: { input: "factory.html" } },
});
