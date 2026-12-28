import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the browser talks to /api on THIS origin; Vite
// forwards it to the Express backend. In production Vercel does the
// same job with a rewrite (see vercel.json) — the frontend never
// needs to know where the API lives.
const API_ORIGIN = process.env.RP_API_ORIGIN ?? "http://localhost:4100";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API_ORIGIN, changeOrigin: true },
      "/health": { target: API_ORIGIN, changeOrigin: true },
    },
  },
});
