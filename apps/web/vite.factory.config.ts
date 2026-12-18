// The static Character Factory demo (factory.html). Data comes from scripts/build_factory_demo.py.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: "../../var/factory-demo/public",
  build: { outDir: "../../var/factory-demo/dist", emptyOutDir: true, rollupOptions: { input: "factory.html" } },
});
