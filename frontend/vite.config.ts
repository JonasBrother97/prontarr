import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const manifest = readFileSync(new URL("../build.zig.zon", import.meta.url), "utf8");
const version = /^\s*\.version\s*=\s*"([^"]+)",\s*$/m.exec(manifest)?.[1];
if (!version) throw new Error("Missing version in build.zig.zon");

export default defineConfig({
  define: { __PRONTARR_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:5882", changeOrigin: true } },
  },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        entryFileNames: "app.js",
        chunkFileNames: "[name].js",
        assetFileNames: "app.[ext]",
      },
    },
  },
});
