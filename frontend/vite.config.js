import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Static page routes from App.tsx: used to write a page shell per route (below)
// and given to the app so the 404 page can send users to the nearest real page.
const APP_ROUTES = (() => {
  try {
    const app = fs.readFileSync(path.resolve(__dirname, "src/App.tsx"), "utf8");
    return [...new Set([...app.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]).filter((r) => !/[:*]/.test(r)))];
  } catch {
    return ["/"];
  }
})();

let buildOutDir = "";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  envDir: "..",
  define: { __APP_ROUTES__: JSON.stringify(APP_ROUTES) },
  plugins: [
    react(),
    // SPA fallback for static hosts: hosts that serve /404.html for unknown paths
    // (and public/_redirects for those that read it) will load the app, and React
    // Router renders the right page. The published host otherwise answers deep
    // links like /dashboard or /auth/callback with a bare "Not Found".
    {
      name: "spa-404-fallback",
      apply: "build",
      configResolved(config) {
        buildOutDir = path.resolve(config.root, config.build.outDir);
      },
      closeBundle() {
        const out = buildOutDir || path.resolve(__dirname, "dist");
        const index = path.join(out, "index.html");
        if (!fs.existsSync(index)) return;
        fs.copyFileSync(index, path.join(out, "404.html"));
        // The published host serves real files only (no SPA fallback), so a
        // refresh on /dashboard answered "Not Found". Put the app shell at every
        // static route from App.tsx (dist/dashboard/index.html, …); the host
        // serves it as that folder's index and React Router takes over.
        // Routes with parameters (/market-intelligence/investor/:slug) can't be
        // pre-generated and still rely on in-app navigation.
        for (const r of APP_ROUTES.filter((x) => x !== "/")) {
          const dir = path.join(out, ...r.split("/").filter(Boolean));
          if (!dir.startsWith(out)) continue;
          fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(index, path.join(dir, "index.html"));
        }
      },
    },
  ],
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    proxy: {
      "/api": {
        target: process.env.VITE_API_URL || "http://localhost:8000",
        changeOrigin: true,
        secure: false,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/react-router-dom/") || id.includes("/scheduler/")) {
            return "vendor-react";
          }
          if (id.includes("@radix-ui")) return "vendor-radix";
          if (id.includes("/recharts/") || id.includes("/d3-")) return "vendor-charts";
          if (id.includes("/three/")) return "vendor-3d";
          if (id.includes("/framer-motion/") || id.includes("/motion-dom/") || id.includes("/motion-utils/")) return "vendor-motion";
          if (id.includes("@supabase")) return "vendor-supabase";
          if (id.includes("@tanstack")) return "vendor-query";
          return undefined;
        },
      },
    },
  },
}));
