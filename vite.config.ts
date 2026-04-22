import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev proxy: browser calls same-origin `/api/login` → forwarded to Flask `http://127.0.0.1:5000/login`.
 * Requires `VITE_API_URL` to be unset/empty in `.env` (see `.env.example`).
 */
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ""),
      },
    },
  },
});
