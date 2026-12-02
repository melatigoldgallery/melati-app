import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import basicSsl from "@vitejs/plugin-basic-ssl";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";

function catalogDryRunPlugin() {
  const dryRunRoot = path.resolve(fileURLToPath(new URL("./sync-agent/_dry_run_out", import.meta.url)));
  return {
    name: "melati-catalog-dry-run",
    configureServer(server) {
      server.middlewares.use("/__catalog_dry_run", (req, res, next) => {
        const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
        const targetPath = path.resolve(dryRunRoot, `.${reqPath}`);
        if (!targetPath.startsWith(dryRunRoot) || !fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
          return next();
        }
        if (targetPath.endsWith(".json")) res.setHeader("Content-Type", "application/json; charset=utf-8");
        else if (targetPath.endsWith(".gz")) res.setHeader("Content-Type", "application/gzip");
        else if (targetPath.endsWith(".webp")) res.setHeader("Content-Type", "image/webp");
        fs.createReadStream(targetPath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), basicSsl(), catalogDryRunPlugin()],
  server: {
    https: process.env.VITE_DEV_HTTPS !== "false", // Default HTTPS; set VITE_DEV_HTTPS=false for browser tool access.
    // Chrome blocks camera on a per-origin basis. Switching from http://localhost:5173
    // to https://localhost:5173 creates a fresh origin and prompts for permission correctly.
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  optimizeDeps: {
    include: ["firebase/app", "firebase/firestore", "firebase/database", "firebase/storage", "firebase/auth"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ["firebase/app", "firebase/firestore", "firebase/auth", "firebase/storage"],
          vendor: ["vue", "vue-router", "pinia"],
        },
      },
    },
    chunkSizeWarningLimit: 1500,
    reportCompressedSize: false,
  },
});
