import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

function cloudflareAnalyticsPlugin(token: string) {
  return {
    name: "cloudflare-web-analytics",
    transformIndexHtml(html: string) {
      if (!token) return html;
      const beacon = JSON.stringify({ token });
      const tag = `    <!-- Cloudflare Web Analytics --><script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${beacon}'></script><!-- End Cloudflare Web Analytics -->\n`;
      return html.replace("</head>", `${tag}  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const cfToken = (env.VITE_CF_ANALYTICS_TOKEN || "").trim();

  return {
    plugins: [react(), tailwindcss(), cloudflareAnalyticsPlugin(cfToken)],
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
  };
});
