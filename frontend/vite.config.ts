import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev proxies /api to the FastAPI backend on :8000. In production the same
// FastAPI container serves this build as static files (same origin).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
