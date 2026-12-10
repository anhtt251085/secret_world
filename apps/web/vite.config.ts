import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/v1": { target: "http://localhost:8000", ws: true },
      "/healthz": "http://localhost:8000",
    },
  },
  test: { environment: "jsdom" },
});
