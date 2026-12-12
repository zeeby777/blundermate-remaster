import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("node_modules/chess.js") ||
            id.includes("node_modules/react-chessboard")
          ) {
            return "chess";
          }
          if (id.includes("node_modules")) return "vendor";
        },
      },
    },
  },
});
